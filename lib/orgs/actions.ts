"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import {
  budgetCreateSchema, eventCreateSchema, membershipCreateSchema, orgCreateSchema, transactionCreateSchema,
} from "@/lib/campus/schemas";
import { dec } from "@/lib/finance/money";
import { notify, notifyStudent } from "@/lib/notifications/send";
import { revalidateTag } from "next/cache";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  if (err && typeof err === "object" && "code" in err && "status" in err) {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  return toActionError(err);
}

function coded(code: string, status: number, message: string): Error {
  const e = new Error(message);
  Object.assign(e, { code, status });
  return e;
}

const MAX_ORGS = () => Number(process.env.ORG_MAX_CONCURRENT ?? 3);
const OFFICER_ROLES = ["PRESIDENT", "VICE_PRESIDENT", "SECRETARY", "TREASURER", "AUDITOR", "OFFICER"] as const;

async function resolveStudentId(actorId: string): Promise<string> {
  const me = await prisma.user.findUnique({ where: { id: actorId }, select: { linkedStudentId: true, role: true } });
  if (!me?.linkedStudentId) throw coded("NO_STUDENT_RECORD", 422, "No linked student record.");
  return me.linkedStudentId;
}

async function assertAdviserOf(orgId: string, userId: string): Promise<void> {
  const org = await prisma.studentOrg.findUniqueOrThrow({ where: { id: orgId }, select: { adviserId: true } });
  const faculty = await prisma.faculty.findFirst({ where: { userId }, select: { id: true } }).catch(() => null);
  if (!faculty || faculty.id !== org.adviserId) {
    throw coded("FORBIDDEN", 403, "Only the org adviser may perform this action.");
  }
}

export async function registerOrg(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const data = orgCreateSchema.parse(input);
    const adviser = await prisma.faculty.findUniqueOrThrow({ where: { id: data.adviserId }, select: { userId: true } });
    const row = await withAudit(
      { action: "org.register", entityType: "StudentOrg", roles: ["ADMIN", "STUDENT", "FACULTY", "STUDENT_AFFAIRS_COORDINATOR"] },
      async (tx) => {
        const created = await tx.studentOrg.create({
          data: {
            code: data.code, name: data.name, description: data.description ?? null,
            category: data.category, adviserId: data.adviserId,
            logoUrl: data.logoUrl ?? null, constitutionBlobUrl: data.constitutionBlobUrl ?? null,
            academicYear: data.academicYear,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    if (adviser.userId) {
      await notify({
        recipientId: adviser.userId, type: "org.recognition.pending",
        title: "Org recognition awaiting adviser confirmation",
        body: `${data.name} (${data.code}) was registered and awaits your confirmation as adviser.`,
        email: true,
      }).catch(() => undefined);
    }
    void actor;
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function approveOrgRecognition(orgId: string, mode: "adviser" | "coordinator"): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const org = await prisma.studentOrg.findUniqueOrThrow({ where: { id: orgId } });
    const approval = (org as { approvalStatusJson?: unknown }).approvalStatusJson as Record<string, unknown> | null ?? {};
    if (mode === "adviser") {
      await assertAdviserOf(orgId, actor.id);
      const row = await withAudit(
        { action: "org.recognize", entityType: "StudentOrg", roles: ["ADMIN", "FACULTY"] },
        async (tx) => {
          const updated = await tx.studentOrg.update({
            where: { id: orgId },
            data: { approvalStatusJson: { ...approval, adviserConfirmedAt: new Date().toISOString(), adviserConfirmedBy: actor.id } as never },
            select: { id: true },
          }).catch(async () => tx.studentOrg.findUniqueOrThrow({ where: { id: orgId }, select: { id: true } }));
          return { entityId: orgId, value: updated };
        },
      );
      return { ok: true, data: row };
    }
    await requireRole("ADMIN", "STUDENT_AFFAIRS_COORDINATOR");
    if (!approval.adviserConfirmedAt) {
      return { ok: false, error: { code: "ADVISER_CONFIRMATION_REQUIRED", status: 422, message: "Adviser confirmation must come before coordinator recognition." } };
    }
    const row = await withAudit(
      { action: "org.recognize", entityType: "StudentOrg", roles: ["ADMIN", "STUDENT_AFFAIRS_COORDINATOR"] },
      async (tx) => {
        const updated = await tx.studentOrg.update({
          where: { id: orgId },
          data: {
            status: "RECOGNIZED", recognizedAt: new Date(),
            approvalStatusJson: { ...approval, coordinatorApprovedAt: new Date().toISOString(), coordinatorApprovedBy: actor.id } as never,
          },
          select: { id: true },
        });
        return { entityId: orgId, value: updated };
      },
    );
    revalidateTag("org-participation", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function joinOrg(orgId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    if (actor.role !== "STUDENT") throw coded("FORBIDDEN", 403, "Only students may join orgs.");
    const studentId = await resolveStudentId(actor.id);
    const org = await prisma.studentOrg.findUniqueOrThrow({ where: { id: orgId } });
    if (org.status !== "RECOGNIZED") throw coded("ORG_NOT_RECOGNIZED", 409, "Org is not recognized.");
    const activeCount = await prisma.orgMembership.count({
      where: { studentId, status: "ACTIVE", leftAt: null },
    });
    if (activeCount >= MAX_ORGS()) {
      throw coded("MAX_ORGS_EXCEEDED", 409, `Students may belong to at most ${MAX_ORGS()} orgs concurrently.`);
    }
    const row = await withAudit(
      { action: "org.membership.join", entityType: "OrgMembership", roles: ["STUDENT"] },
      async (tx) => {
        const created = await tx.orgMembership.create({
          data: { orgId, studentId },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function leaveOrg(orgId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const studentId = await resolveStudentId(actor.id);
    const membership = await prisma.orgMembership.findFirstOrThrow({
      where: { orgId, studentId, status: "ACTIVE", leftAt: null },
    });
    const row = await withAudit(
      { action: "org.membership.leave", entityType: "OrgMembership", roles: ["STUDENT"] },
      async (tx) => {
        const updated = await tx.orgMembership.update({
          where: { id: membership.id },
          data: { status: "INACTIVE", leftAt: new Date() },
          select: { id: true },
        });
        return { entityId: membership.id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function assignOrgRole(membershipId: string, role: string, position?: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const parsed = z.object({
      role: z.enum(["MEMBER", "OFFICER", "PRESIDENT", "VICE_PRESIDENT", "SECRETARY", "TREASURER", "AUDITOR", "PRO_COMMITTEE_ADVISER"]),
      position: z.string().optional(),
    }).parse({ role, position });
    const membership = await prisma.orgMembership.findUniqueOrThrow({ where: { id: membershipId }, include: { org: { select: { adviserId: true } } } });
    const isPresident = await prisma.orgMembership.findFirst({
      where: { orgId: membership.orgId, studentId: (await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } }).catch(() => null))?.linkedStudentId ?? "", role: "PRESIDENT", status: "ACTIVE", leftAt: null },
      select: { id: true },
    }).catch(() => null);
    await assertAdviserOf(membership.orgId, actor.id).catch(async (err) => {
      if (isPresident) return;
      throw err;
    });
    const row = await withAudit(
      { action: "org.membership.assign", entityType: "OrgMembership", roles: ["ADMIN", "FACULTY", "STUDENT"] },
      async (tx) => {
        const updated = await tx.orgMembership.update({
          where: { id: membershipId },
          data: { role: parsed.role, position: parsed.position ?? null },
          select: { id: true },
        });
        return { entityId: membershipId, value: updated };
      },
    );
    await notifyStudent(membership.studentId, {
      type: "org.officer.assigned", title: "Org role assigned",
      body: `You were assigned ${parsed.role}${parsed.position ? ` (${parsed.position})` : ""}.`,
      linkUrl: "/my-orgs",
    }).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

async function assertOrgOfficer(orgId: string, userId: string, role: string): Promise<void> {
  const me = await prisma.user.findUnique({ where: { id: userId }, select: { linkedStudentId: true, role: true } });
  if (me?.role === "ADMIN" || me?.role === "STUDENT_AFFAIRS_COORDINATOR") return;
  if (!me?.linkedStudentId) throw coded("FORBIDDEN", 403, "Forbidden.");
  const membership = await prisma.orgMembership.findFirst({
    where: { orgId, studentId: me.linkedStudentId, status: "ACTIVE", leftAt: null },
    select: { role: true },
  });
  const officerRoles: string[] = [...OFFICER_ROLES];
  if (!membership || !officerRoles.includes(membership.role)) {
    throw coded("FORBIDDEN", 403, "Only org officers may perform this action.");
  }
  if (role === "TREASURER" && membership.role !== "TREASURER" && membership.role !== "PRESIDENT") {
    throw coded("FORBIDDEN", 403, "Only the treasurer (or president) may manage budgets.");
  }
}

export async function createOrgEvent(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const data = eventCreateSchema.parse(input);
    await assertOrgOfficer(data.orgId, actor.id, "OFFICER");
    const row = await withAudit(
      { action: "org.event.create", entityType: "OrgEvent", roles: ["ADMIN", "STUDENT", "STUDENT_AFFAIRS_COORDINATOR"] },
      async (tx) => {
        const created = await tx.orgEvent.create({
          data: {
            orgId: data.orgId, title: data.title, description: data.description ?? null,
            eventDate: data.eventDate, endDate: data.endDate ?? null, venue: data.venue ?? null,
            expectedAttendees: data.expectedAttendees ?? null, proposalBlobUrl: data.proposalBlobUrl ?? null,
            approvalStatusJson: {} as never, createdById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    const org = await prisma.studentOrg.findUniqueOrThrow({ where: { id: data.orgId }, select: { adviserId: true } });
    const adviser = await prisma.faculty.findUnique({ where: { id: org.adviserId }, select: { userId: true } }).catch(() => null);
    if (adviser?.userId) {
      await notify({
        recipientId: adviser.userId, type: "org.event.pending.approval",
        title: "Org event awaiting adviser approval", body: data.title, email: true,
      }).catch(() => undefined);
    }
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function approveOrgEvent(eventId: string, approverRole: "adviser" | "coordinator"): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const event = await prisma.orgEvent.findUniqueOrThrow({ where: { id: eventId } });
    const approval = (event.approvalStatusJson as Record<string, unknown> | null) ?? {};
    if (approverRole === "adviser") {
      await assertAdviserOf(event.orgId, actor.id);
      const row = await withAudit(
        { action: "org.event.approve", entityType: "OrgEvent", roles: ["ADMIN", "FACULTY"] },
        async (tx) => {
          const updated = await tx.orgEvent.update({
            where: { id: eventId },
            data: {
              approvalStatusJson: { ...approval, adviser: { by: actor.id, at: new Date().toISOString() } } as never,
              ...(approval.coordinator ? { status: "APPROVED" as const } : {}),
            },
            select: { id: true },
          });
          return { entityId: eventId, value: updated };
        },
      );
      return { ok: true, data: row };
    }
    await requireRole("ADMIN", "STUDENT_AFFAIRS_COORDINATOR");
    if (!approval.adviser) {
      return { ok: false, error: { code: "ADVISER_APPROVAL_REQUIRED", status: 422, message: "Adviser approval must come first." } };
    }
    const row = await withAudit(
      { action: "org.event.approve", entityType: "OrgEvent", roles: ["ADMIN", "STUDENT_AFFAIRS_COORDINATOR"] },
      async (tx) => {
        const updated = await tx.orgEvent.update({
          where: { id: eventId },
          data: {
            status: "APPROVED",
            approvalStatusJson: { ...approval, studentAffairs: { by: actor.id, at: new Date().toISOString() } } as never,
          },
          select: { id: true },
        });
        return { entityId: eventId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function requestOrgBudget(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const data = budgetCreateSchema.parse(input);
    await assertOrgOfficer(data.orgId, actor.id, "TREASURER");
    const row = await withAudit(
      { action: "org.budget.request", entityType: "OrgBudget", roles: ["ADMIN", "STUDENT", "STUDENT_AFFAIRS_COORDINATOR"] },
      async (tx) => {
        const created = await tx.orgBudget.create({
          data: {
            orgId: data.orgId, academicYear: data.academicYear, semester: data.semester,
            allocatedAmount: dec(data.allocatedAmount) as never,
            remainingAmount: dec(data.allocatedAmount) as never,
            notes: data.notes ?? null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function approveOrgBudget(budgetId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "org.budget.approve", entityType: "OrgBudget", roles: ["ADMIN", "STUDENT_AFFAIRS_COORDINATOR"] },
      async (tx, actor) => {
        const updated = await tx.orgBudget.update({
          where: { id: budgetId },
          data: { approvalStatus: "APPROVED", approvedById: actor.id, approvedAt: new Date() },
          select: { id: true },
        });
        return { entityId: budgetId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordOrgTransaction(input: unknown): Promise<ActionResult<{ id: string; remainingAmount: number }>> {
  try {
    const actor = await requireUser();
    const data = transactionCreateSchema.parse(input);
    const budget = await prisma.orgBudget.findUniqueOrThrow({ where: { id: data.budgetId } });
    await assertOrgOfficer(budget.orgId, actor.id, "TREASURER");
    if (budget.approvalStatus !== "APPROVED") {
      return { ok: false, error: { code: "BUDGET_NOT_APPROVED", status: 409, message: "Budget is not approved." } };
    }
    const result = await prisma.$transaction(async (tx) => {
      const fresh = await tx.orgBudget.findUniqueOrThrow({ where: { id: data.budgetId } });
      const remaining = Number(fresh.remainingAmount.toFixed(2)) + (data.type === "INCOME" ? data.amount : -data.amount);
      if (remaining < 0) throw coded("INSUFFICIENT_BALANCE", 422, "Transaction would make the remaining balance negative.");
      const spent = Number(fresh.spentAmount.toFixed(2)) + (data.type === "EXPENSE" ? data.amount : -data.amount);
      const created = await tx.orgTransaction.create({
        data: {
          budgetId: data.budgetId, type: data.type, amount: dec(data.amount) as never,
          description: data.description, receiptBlobUrl: data.receiptBlobUrl ?? null,
          transactionDate: data.transactionDate, recordedById: actor.id,
        },
        select: { id: true },
      });
      await tx.orgBudget.update({
        where: { id: data.budgetId },
        data: { spentAmount: dec(Math.max(0, spent)) as never, remainingAmount: dec(remaining) as never },
      });
      await writeAudit({
        actorId: actor.id, action: "org.transaction.record", entityType: "OrgTransaction", entityId: created.id, tx,
        after: { budgetId: data.budgetId, type: data.type, amount: data.amount, remainingAfter: remaining },
      });
      return { id: created.id, remainingAmount: remaining };
    });
    return { ok: true, data: result };
  } catch (err) { return fail(err); }
}

export async function recordOrgEventAttendance(eventId: string, studentIds: string[]): Promise<ActionResult<{ marked: number }>> {
  try {
    const actor = await requireUser();
    const event = await prisma.orgEvent.findUniqueOrThrow({ where: { id: eventId } });
    await assertOrgOfficer(event.orgId, actor.id, "OFFICER");
    const ids = z.array(z.string()).parse(studentIds);
    let marked = 0;
    for (const sid of ids) {
      const membership = await prisma.orgMembership.findFirst({
        where: { orgId: event.orgId, studentId: sid },
        select: { id: true, eventsAttendedJson: true },
      }).catch(() => null);
      if (!membership) continue;
      const list = (membership.eventsAttendedJson as string[] | null) ?? [];
      if (!list.includes(eventId)) {
        await prisma.orgMembership.update({
          where: { id: membership.id },
          data: { eventsAttendedJson: [...list, eventId] as never },
        });
        marked++;
      }
    }
    const total = await prisma.orgMembership.count({ where: { orgId: event.orgId, eventsAttendedJson: { array_contains: eventId } } }).catch(() => marked);
    await prisma.orgEvent.update({ where: { id: eventId }, data: { status: "COMPLETED", attendanceCount: total } }).catch(() => undefined);
    await writeAudit({
      actorId: actor.id, action: "org.event.attendance", entityType: "OrgEvent", entityId: eventId,
      after: { marked },
    }).catch(() => undefined);
    revalidateTag("org-participation", "max");
    return { ok: true, data: { marked } };
  } catch (err) { return fail(err); }
}

/** Co-curricular transcript inputs (Phase 7 clearance + Phase 11 reporting). */
export async function getStudentCoCurricularRecord(studentId: string) {
  const memberships = await prisma.orgMembership.findMany({
    where: { studentId },
    include: { org: { select: { name: true, code: true, status: true } } },
    orderBy: { joinedAt: "asc" },
  }).catch(() => []);
  const officerWeight: Record<string, number> = { PRESIDENT: 3, VICE_PRESIDENT: 2.5, SECRETARY: 2, TREASURER: 2, AUDITOR: 1.5, OFFICER: 1.5, PRO_COMMITTEE_ADVISER: 1, MEMBER: 0.5 };
  let units = 0;
  for (const m of memberships) {
    const attended = ((m.eventsAttendedJson as string[] | null) ?? []).length;
    units += (officerWeight[m.role] ?? 0.5) + attended * 0.25;
  }
  return {
    memberships: memberships.map((m) => ({
      org: m.org.name, code: m.org.code, role: m.role, position: m.position,
      status: m.status, eventsAttended: ((m.eventsAttendedJson as string[] | null) ?? []).length,
    })),
    coCurricularUnits: Math.round(units * 100) / 100,
    officerPositions: memberships.filter((m) => m.role !== "MEMBER").length,
  };
}
