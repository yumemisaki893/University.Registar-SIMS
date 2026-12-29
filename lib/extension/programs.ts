"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { ForbiddenError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { extensionActivitySchema, extensionProgramCreateSchema } from "@/lib/research/schemas";
import { EXTENSION_DIRECTOR_ROLES, coded, fail, type ActionResult } from "@/lib/research/shared";
import { assertCampusAccess, assertDepartmentAccess } from "@/lib/governance/scope";
import { notify } from "@/lib/notifications/send";
import { revalidateTag } from "next/cache";

async function myFacultyId(userId: string): Promise<string | null> {
  const f = await prisma.faculty.findFirst({ where: { userId }, select: { id: true } }).catch(() => null);
  return f?.id ?? null;
}

export async function createExtensionProgram(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = extensionProgramCreateSchema.parse(input);
    const actor = await requireUser();
    const isDirector = (EXTENSION_DIRECTOR_ROLES as readonly string[]).includes(actor.role);
    if (!isDirector && actor.role !== "DEPARTMENT_HEAD") throw new ForbiddenError("EXTENSION_DIRECTOR, ADMIN, or scoped DEPARTMENT_HEAD required.");
    if (actor.role === "DEPARTMENT_HEAD") {
      await assertDepartmentAccess(actor, data.departmentId);
      await assertCampusAccess({ ...actor, role: actor.role as never }, data.campusId);
    }
    const row = await withAudit(
      { action: "extension.program.create", entityType: "ExtensionProgram", roles: ["EXTENSION_DIRECTOR", "ADMIN", "DEPARTMENT_HEAD"], departmentId: data.departmentId, campusId: data.campusId },
      async (tx) => {
        const clash = await tx.extensionProgram.findUnique({ where: { code: data.code }, select: { id: true } }).catch(() => null);
        if (clash) throw coded("CODE_EXISTS", 409, `Extension program code ${data.code} already exists.`);
        const created = await tx.extensionProgram.create({
          data: {
            code: data.code, name: data.name, description: data.description ?? null,
            thematicArea: data.thematicArea, extensionType: data.extensionType,
            leadCenterId: data.leadCenterId ?? null, departmentId: data.departmentId, campusId: data.campusId,
            leadFacultyId: data.leadFacultyId,
            partnerBeneficiaryJson: data.partnerBeneficiaryJson as never,
            targetCommunitiesJson: data.targetCommunitiesJson as never,
            targetBeneficiaries: data.targetBeneficiaries ?? null,
            startDate: data.startDate, endDate: data.endDate ?? null,
            budgetSource: data.budgetSource ?? null, budgetAmount: data.budgetAmount ?? null,
            budgetCurrency: data.budgetCurrency, fundingGrantId: data.fundingGrantId ?? null,
            sdgAlignmentJson: (data.sdgAlignmentJson ?? null) as never,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("extension-impact", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

async function assertProgramWrite(actor: { id: string; role: string }, program: { leadFacultyId: string; departmentId: string; campusId: string }): Promise<void> {
  if ((EXTENSION_DIRECTOR_ROLES as readonly string[]).includes(actor.role)) return;
  const fid = await myFacultyId(actor.id);
  if (fid === program.leadFacultyId) return;
  if (actor.role === "DEPARTMENT_HEAD") {
    await assertDepartmentAccess(actor, program.departmentId);
    await assertCampusAccess({ ...actor, role: actor.role as never }, program.campusId);
    return;
  }
  throw new ForbiddenError("Only EXTENSION_DIRECTOR, the lead faculty, or scoped DEPARTMENT_HEAD may modify this program.");
}

export async function updateExtensionProgram(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = extensionProgramCreateSchema.partial().parse(input);
    const actor = await requireUser();
    const program = await prisma.extensionProgram.findUniqueOrThrow({ where: { id } });
    await assertProgramWrite(actor, program);
    const row = await withAudit(
      { action: "extension.program.update", entityType: "ExtensionProgram", roles: ["EXTENSION_DIRECTOR", "ADMIN", "DEPARTMENT_HEAD", "FACULTY"], departmentId: program.departmentId, campusId: program.campusId },
      async (tx) => {
        const updated = await tx.extensionProgram.update({
          where: { id },
          data: {
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.description !== undefined ? { description: data.description } : {}),
            ...(data.targetBeneficiaries !== undefined ? { targetBeneficiaries: data.targetBeneficiaries } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function approveExtensionProgram(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    if (!(EXTENSION_DIRECTOR_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("EXTENSION_DIRECTOR or ADMIN required.");
    const row = await withAudit(
      { action: "extension.program.approve", entityType: "ExtensionProgram", roles: [...EXTENSION_DIRECTOR_ROLES] },
      async (tx) => {
        const updated = await tx.extensionProgram.update({ where: { id }, data: { status: "APPROVED" }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function activateExtensionProgram(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    if (!(EXTENSION_DIRECTOR_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("EXTENSION_DIRECTOR or ADMIN required.");
    const row = await withAudit(
      { action: "extension.program.activate", entityType: "ExtensionProgram", roles: [...EXTENSION_DIRECTOR_ROLES] },
      async (tx) => {
        const updated = await tx.extensionProgram.update({ where: { id }, data: { status: "ACTIVE" }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function completeExtensionProgram(id: string, input: { actualEndDate: string | Date; impactSummary: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ actualEndDate: z.coerce.date(), impactSummary: z.string().trim().min(20) }).parse(input);
    const actor = await requireUser();
    if (!(EXTENSION_DIRECTOR_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("EXTENSION_DIRECTOR or ADMIN required.");
    const program = await prisma.extensionProgram.findUniqueOrThrow({ where: { id } });
    if ((program.targetBeneficiaries ?? 0) >= 50) {
      const endline = await prisma.extensionImpactAssessment.findFirst({ where: { programId: id, assessmentType: "ENDLINE" } }).catch(() => null);
      if (!endline) throw coded("ENDLINE_REQUIRED", 422, "Programs targeting 50+ beneficiaries require an ENDLINE impact assessment before completion.");
    }
    const row = await withAudit(
      { action: "extension.program.complete", entityType: "ExtensionProgram", roles: [...EXTENSION_DIRECTOR_ROLES], departmentId: program.departmentId, campusId: program.campusId },
      async (tx) => {
        const updated = await tx.extensionProgram.update({
          where: { id },
          data: { status: "COMPLETED", actualEndDate: parsed.actualEndDate, impactSummary: parsed.impactSummary },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function terminateExtensionProgram(id: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(5) }).parse({ reason });
    const row = await withAudit(
      { action: "extension.program.terminate", entityType: "ExtensionProgram", roles: ["ADMIN"], contextJson: { reason: parsed.reason } },
      async (tx) => {
        const updated = await tx.extensionProgram.update({ where: { id }, data: { status: "TERMINATED", impactSummary: parsed.reason }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function createExtensionActivity(programId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = extensionActivitySchema.parse(input);
    const actor = await requireUser();
    const program = await prisma.extensionProgram.findUniqueOrThrow({ where: { id: programId } });
    await assertProgramWrite(actor, program);
    const row = await withAudit(
      { action: "extension.activity.create", entityType: "ExtensionActivity", roles: ["EXTENSION_DIRECTOR", "ADMIN", "FACULTY", "DEPARTMENT_HEAD"], departmentId: program.departmentId, campusId: program.campusId },
      async (tx) => {
        const created = await tx.extensionActivity.create({
          data: {
            programId, title: data.title, description: data.description ?? null,
            activityType: data.activityType, scheduledAt: data.scheduledAt, endAt: data.endAt ?? null,
            venue: data.venue ?? null, mode: data.mode,
            leadFacilitatorId: data.leadFacilitatorId ?? null,
            participantType: data.participantType ?? null, participants: data.participants,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateExtensionActivity(activityId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = extensionActivitySchema.partial().parse(input);
    const actor = await requireUser();
    const activity = await prisma.extensionActivity.findUniqueOrThrow({ where: { id: activityId }, include: { program: true } });
    await assertProgramWrite(actor, activity.program);
    const row = await withAudit(
      { action: "extension.activity.update", entityType: "ExtensionActivity", roles: ["EXTENSION_DIRECTOR", "ADMIN", "FACULTY", "DEPARTMENT_HEAD"] },
      async (tx) => {
        const updated = await tx.extensionActivity.update({
          where: { id: activityId },
          data: {
            ...(data.title !== undefined ? { title: data.title } : {}),
            ...(data.scheduledAt !== undefined ? { scheduledAt: data.scheduledAt } : {}),
            ...(data.participants !== undefined ? { participants: data.participants } : {}),
          },
          select: { id: true },
        });
        return { entityId: activityId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function completeExtensionActivity(activityId: string, input: { postActivityReport: string; photoBlobUrls?: string[]; attendanceSheetBlobUrl?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({
      postActivityReport: z.string().trim().min(10),
      photoBlobUrls: z.array(z.string()).optional(),
      attendanceSheetBlobUrl: z.string().optional(),
    }).parse(input);
    const actor = await requireUser();
    const activity = await prisma.extensionActivity.findUniqueOrThrow({ where: { id: activityId }, include: { program: true } });
    await assertProgramWrite(actor, activity.program);
    const row = await withAudit(
      { action: "extension.activity.complete", entityType: "ExtensionActivity", roles: ["EXTENSION_DIRECTOR", "ADMIN", "FACULTY", "DEPARTMENT_HEAD"] },
      async (tx) => {
        const participants = await tx.extensionBeneficiaryAttendance.count({ where: { activityId, attended: true } }).catch(() => 0);
        const updated = await tx.extensionActivity.update({
          where: { id: activityId },
          data: {
            status: "COMPLETED", postActivityReport: parsed.postActivityReport,
            photoBlobUrlsJson: (parsed.photoBlobUrls ?? null) as never,
            attendanceSheetBlobUrl: parsed.attendanceSheetBlobUrl ?? null,
            participants: participants > 0 ? participants : activity.participants,
          },
          select: { id: true },
        });
        return { entityId: activityId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function cancelExtensionActivity(activityId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(5) }).parse({ reason });
    const actor = await requireUser();
    if (!(EXTENSION_DIRECTOR_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("EXTENSION_DIRECTOR or ADMIN required.");
    const row = await withAudit(
      { action: "extension.activity.cancel", entityType: "ExtensionActivity", roles: [...EXTENSION_DIRECTOR_ROLES], contextJson: { reason: parsed.reason } },
      async (tx) => {
        const updated = await tx.extensionActivity.update({ where: { id: activityId }, data: { status: "CANCELLED", postActivityReport: parsed.reason }, select: { id: true } });
        return { entityId: activityId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function notifyActivityScheduled(programId: string): Promise<void> {
  const program = await prisma.extensionProgram.findUnique({ where: { id: programId }, select: { leadFacultyId: true, name: true } }).catch(() => null);
  if (!program) return;
  const f = await prisma.faculty.findUnique({ where: { id: program.leadFacultyId }, select: { userId: true } }).catch(() => null);
  if (f?.userId) await notify({ recipientId: f.userId, type: "extension.activity.scheduled", title: "Extension activity scheduled", body: program.name, linkUrl: `/extension/programs/${programId}` }).catch(() => undefined);
}
