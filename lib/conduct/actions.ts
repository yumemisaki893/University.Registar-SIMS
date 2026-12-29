"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { notifyStudent } from "@/lib/notifications/send";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

class AppealWindowError extends Error {
  readonly code = "APPEAL_WINDOW_EXPIRED" as const;
  constructor() {
    super("The appeal window for this case has expired.");
    this.name = "AppealWindowError";
  }
}

/** Raised when a clearance-type document is requested for a student with a blocking sanction. */
class ConductClearanceRequiredError extends Error {
  readonly code = "CONDUCT_CLEARANCE_REQUIRED" as const;
  constructor(message: string) {
    super(message);
    this.name = "ConductClearanceRequiredError";
  }
}

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof AppealWindowError) {
    return { ok: false, error: { code: "APPEAL_WINDOW_EXPIRED", status: 409, message: err.message } };
  }
  if (err instanceof ConductClearanceRequiredError) {
    return { ok: false, error: { code: "CONDUCT_CLEARANCE_REQUIRED", status: 409, message: err.message } };
  }
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  return toActionError(err);
}

/** GOOD_MORAL / NO_DISCIPLINARY_CASE gate: active EXPULSION/SUSPENSION/HOLD_ON_RECORDS sanctions block. */
export async function assertConductClear(studentId: string): Promise<void> {
  const blocking = await prisma.disciplinarySanction.findFirst({
    where: {
      status: "ACTIVE",
      sanctionType: { in: ["EXPULSION", "SUSPENSION", "HOLD_ON_RECORDS"] },
      case: { incident: { studentId } },
    },
    select: { sanctionType: true, description: true },
  });
  if (blocking) {
    throw new ConductClearanceRequiredError(
      `Conduct clearance required: active ${blocking.sanctionType} sanction — ${blocking.description}.`,
    );
  }
}

async function notifyGuardianIfShared(studentId: string, input: { type: string; title: string; body: string; linkUrl?: string }) {
  const links = await prisma.studentGuardian.findMany({
    where: { studentId, consentToShare: true, consentRevokedAt: null },
    include: { guardian: { select: { userId: true } } },
  });
  const { notify } = await import("@/lib/notifications/send");
  for (const link of links) {
    const resources = (link.sharedResourcesJson as string[] | null) ?? [];
    if (!resources.includes("conduct")) continue;
    if (link.guardian.userId) {
      await notify({ recipientId: link.guardian.userId, type: input.type, title: input.title, body: input.body, linkUrl: input.linkUrl }).catch(() => undefined);
    }
  }
}

const reportSchema = z.object({
  studentId: z.string().min(1),
  category: z.enum(["ACADEMIC_DISHONESTY", "BULLYING", "CYBERBULLYING", "HAZING", "DRUG_OFFENSE", "ALCOHOL_OFFENSE", "PROPERTY_DAMAGE", "PHYSICAL_ALTERCATION", "THEFT", "CHEATING", "NON_COMPLIANCE", "OTHER"]),
  severity: z.enum(["MINOR", "MODERATE", "SERIOUS", "CRITICAL"]),
  description: z.string().trim().min(1),
  occurredAt: z.coerce.date(),
  location: z.string().trim().optional(),
  witnesses: z.array(z.object({ name: z.string(), contact: z.string().optional(), statement: z.string().optional() })).optional(),
  evidence: z.array(z.string().url()).optional(),
});

/** Any authenticated user may report (RA 10627 intake). */
export async function reportIncident(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const data = reportSchema.parse(input);
    const result = await withAudit(
      { action: "conduct.report", entityType: "DisciplinaryIncident", roles: ["ADMIN", "REGISTRAR", "FACULTY", "STUDENT", "COUNSELOR", "DISCIPLINE_OFFICER", "DEAN", "FINANCE", "LIBRARY", "PARENT"] },
      async (tx) => {
        const row = await tx.disciplinaryIncident.create({
          data: {
            studentId: data.studentId,
            reportedById: actor.id,
            reportedByRole: actor.role,
            occurredAt: data.occurredAt,
            location: data.location ?? null,
            category: data.category,
            severity: data.severity,
            description: data.description,
            witnessesJson: (data.witnesses ?? null) as never,
            evidenceBlobUrlsJson: (data.evidence ?? null) as never,
          },
          select: { id: true },
        });
        return { entityId: row.id, value: { id: row.id } };
      },
    );
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function startInvestigation(incidentId: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("DISCIPLINE_OFFICER", "ADMIN");
    const before = await prisma.disciplinaryIncident.findUniqueOrThrow({ where: { id: incidentId } });
    await withAudit(
      { action: "conduct.report", entityType: "DisciplinaryIncident", roles: ["DISCIPLINE_OFFICER", "ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.disciplinaryIncident.update({ where: { id: incidentId }, data: { status: "UNDER_INVESTIGATION" } });
        return { entityId: incidentId, value: { id: incidentId } };
      },
    );
    await notifyStudent(before.studentId, {
      type: "conduct.incident.reported",
      title: "Incident under investigation",
      body: `An incident (${before.category}) is under investigation. You will be notified of next steps (due process).`,
      linkUrl: `/students/${before.studentId}?tab=conduct`,
      email: true,
    }).catch(() => undefined);
    await notifyGuardianIfShared(before.studentId, {
      type: "conduct.incident.reported",
      title: "Incident under investigation",
      body: `An incident concerning your student is under investigation.`,
    }).catch(() => undefined);
    return { ok: true, data: { id: incidentId } };
  } catch (err) {
    return fail(err);
  }
}

export async function fileCase(incidentId: string, caseNumber?: string): Promise<ActionResult<{ id: string; caseNumber: string }>> {
  try {
    await requireRole("DISCIPLINE_OFFICER", "ADMIN");
    const incident = await prisma.disciplinaryIncident.findUniqueOrThrow({ where: { id: incidentId } });
    const year = new Date().getFullYear();
    let number = caseNumber;
    if (!number) {
      const count = await prisma.disciplinaryCase.count({ where: { caseNumber: { startsWith: `DC-${year}-` } } });
      number = `DC-${year}-${String(count + 1).padStart(3, "0")}`;
    }
    const result = await withAudit(
      { action: "conduct.case.file", entityType: "DisciplinaryCase", roles: ["DISCIPLINE_OFFICER", "ADMIN"], loadBefore: async () => incident },
      async (tx) => {
        const row = await tx.disciplinaryCase.create({
          data: {
            incidentId,
            caseNumber: number!,
            dueProcessStepsJson: [{ step: "CASE_FILED", completedAt: new Date().toISOString(), by: incident.reportedById, notes: "Case filed; respondent notified of allegations and hearing rights." }] as never,
          },
          select: { id: true, caseNumber: true },
        });
        await tx.disciplinaryIncident.update({ where: { id: incidentId }, data: { status: "CASE_FILED" } });
        return { entityId: row.id, value: { id: row.id, caseNumber: row.caseNumber } };
      },
    );
    await notifyStudent(incident.studentId, {
      type: "conduct.case.filed",
      title: "Disciplinary case filed",
      body: `Case ${result.caseNumber} was filed. You have the right to be heard and to present evidence.`,
      linkUrl: `/students/${incident.studentId}?tab=conduct`,
      email: true,
    }).catch(() => undefined);
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

async function appendDueProcessStep(caseId: string, step: string, notes: string) {
  const kase = await prisma.disciplinaryCase.findUniqueOrThrow({ where: { id: caseId } });
  const steps = (kase.dueProcessStepsJson as { step: string; completedAt: string; by: string; notes: string }[]) ?? [];
  return [...steps, { step, completedAt: new Date().toISOString(), by: "system", notes }];
}

export async function scheduleHearing(caseId: string, hearingAt: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("DISCIPLINE_OFFICER", "ADMIN");
    const when = z.coerce.date().parse(hearingAt);
    const before = await prisma.disciplinaryCase.findUniqueOrThrow({ where: { id: caseId } });
    const steps = await appendDueProcessStep(caseId, "HEARING_SCHEDULED", `Hearing set for ${when.toISOString()}`);
    await withAudit(
      { action: "conduct.hearing.schedule", entityType: "DisciplinaryCase", roles: ["DISCIPLINE_OFFICER", "ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.disciplinaryCase.update({ where: { id: caseId }, data: { status: "HEARING_SCHEDULED", hearingAt: when, dueProcessStepsJson: steps as never } });
        return { entityId: caseId, value: { id: caseId } };
      },
    );
    const incident = await prisma.disciplinaryIncident.findUniqueOrThrow({ where: { id: before.incidentId } });
    await notifyStudent(incident.studentId, {
      type: "conduct.hearing.scheduled",
      title: "Hearing scheduled",
      body: `Your hearing for case ${before.caseNumber} is on ${when.toISOString().slice(0, 10)}.`,
      linkUrl: `/students/${incident.studentId}?tab=conduct`,
      email: true,
    }).catch(() => undefined);
    await notifyGuardianIfShared(incident.studentId, {
      type: "conduct.hearing.scheduled",
      title: "Hearing scheduled",
      body: `A hearing was scheduled for case ${before.caseNumber} on ${when.toISOString().slice(0, 10)}.`,
    }).catch(() => undefined);
    return { ok: true, data: { id: caseId } };
  } catch (err) {
    return fail(err);
  }
}

export async function recordHearingNotes(caseId: string, notes: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("DISCIPLINE_OFFICER");
    const parsed = z.string().trim().min(1).parse(notes);
    const before = await prisma.disciplinaryCase.findUniqueOrThrow({ where: { id: caseId } });
    const steps = await appendDueProcessStep(caseId, "HEARING_NOTES", parsed);
    await withAudit(
      { action: "conduct.hearing.notes", entityType: "DisciplinaryCase", roles: ["DISCIPLINE_OFFICER"], loadBefore: async () => before },
      async (tx) => {
        await tx.disciplinaryCase.update({ where: { id: caseId }, data: { hearingNotes: parsed, dueProcessStepsJson: steps as never } });
        return { entityId: caseId, value: { id: caseId } };
      },
    );
    return { ok: true, data: { id: caseId } };
  } catch (err) {
    return fail(err);
  }
}

const resolveSchema = z.object({
  resolutionSummary: z.string().trim().min(1),
  sanctions: z.array(z.object({
    sanctionType: z.enum(["WARNING", "REPRIMAND", "COMMUNITY_SERVICE", "SUSPENSION", "EXPULSION", "EXCLUSION", "DISMISSAL", "RESTITUTION", "HOLD_ON_RECORDS"]),
    description: z.string().trim().min(1),
    durationDays: z.coerce.number().int().min(0).optional(),
    blocks: z.array(z.string()).optional(),
  })).default([]),
});

export async function resolveCase(caseId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("DISCIPLINE_OFFICER", "ADMIN");
    const data = resolveSchema.parse(input);
    const before = await prisma.disciplinaryCase.findUniqueOrThrow({ where: { id: caseId } });
    const appealDays = Number(process.env.CONDUCT_APPEAL_WINDOW_DAYS ?? 15) || 15;
    const result = await withAudit(
      { action: "conduct.case.resolve", entityType: "DisciplinaryCase", roles: ["DISCIPLINE_OFFICER", "ADMIN"], loadBefore: async () => before },
      async (tx, actor) => {
        const resolvedAt = new Date();
        await tx.disciplinaryCase.update({
          where: { id: caseId },
          data: {
            status: "RESOLVED",
            resolutionSummary: data.resolutionSummary,
            resolvedAt,
            resolvedById: actor.id,
            appealDeadline: new Date(resolvedAt.getTime() + appealDays * 86400000),
          },
        });
        for (const s of data.sanctions) {
          await tx.disciplinarySanction.create({
            data: {
              caseId,
              sanctionType: s.sanctionType,
              description: s.description,
              durationDays: s.durationDays ?? null,
              effectiveFrom: resolvedAt,
              status: "ACTIVE",
              blocksJson: (s.blocks ?? null) as never,
            },
          });
        }
        return { entityId: caseId, value: { id: caseId } };
      },
    );
    const incident = await prisma.disciplinaryIncident.findUniqueOrThrow({ where: { id: before.incidentId } });
    await notifyStudent(incident.studentId, {
      type: "conduct.case.resolved",
      title: "Case resolved",
      body: `Case ${before.caseNumber} resolved: ${data.resolutionSummary}. You may appeal within ${appealDays} days.`,
      linkUrl: `/students/${incident.studentId}?tab=conduct`,
      email: true,
    }).catch(() => undefined);
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function fileAppeal(caseId: string, appealText: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const parsed = z.string().trim().min(1).parse(appealText);
    const kase = await prisma.disciplinaryCase.findUniqueOrThrow({ where: { id: caseId }, include: { incident: true } });
    if (actor.role === "STUDENT") {
      const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
      if (!me?.linkedStudentId || me.linkedStudentId !== kase.incident.studentId) {
        throw new ForbiddenError("Students may appeal only their own cases.");
      }
    } else if (actor.role !== "PARENT") {
      throw new ForbiddenError("Only the student (or consenting guardian) may file an appeal.");
    }
    if (kase.appealDeadline && kase.appealDeadline < new Date()) throw new AppealWindowError();
    if (kase.status !== "RESOLVED") throw new Error(`Cannot appeal a case in status ${kase.status}.`);
    await withAudit(
      { action: "conduct.appeal.file", entityType: "DisciplinaryCase", roles: ["STUDENT", "PARENT", "ADMIN", "REGISTRAR", "FACULTY", "COUNSELOR", "DISCIPLINE_OFFICER", "DEAN", "FINANCE", "LIBRARY"] },
      async (tx) => {
        await tx.disciplinaryCase.update({
          where: { id: caseId },
          data: { status: "APPEALED", appealFiledAt: new Date(), appealOutcome: parsed },
        });
        await tx.disciplinarySanction.updateMany({ where: { caseId, status: "ACTIVE" }, data: { status: "APPEALED" } });
        return { entityId: caseId, value: { id: caseId } };
      },
    );
    return { ok: true, data: { id: caseId } };
  } catch (err) {
    return fail(err);
  }
}

export async function resolveAppeal(caseId: string, outcome: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN");
    const parsed = z.string().trim().min(1).parse(outcome);
    const kase = await prisma.disciplinaryCase.findUniqueOrThrow({ where: { id: caseId } });
    if (kase.status !== "APPEALED") throw new Error(`Case is not under appeal (status ${kase.status}).`);
    if (kase.resolvedById && kase.resolvedById === (await requireUser()).id) {
      throw new ForbiddenError("The original resolver cannot decide the appeal.");
    }
    await withAudit(
      { action: "conduct.appeal.resolve", entityType: "DisciplinaryCase", roles: ["ADMIN"], loadBefore: async () => kase },
      async (tx) => {
        await tx.disciplinaryCase.update({
          where: { id: caseId },
          data: { status: "APPEAL_RESOLVED", appealOutcome: parsed },
        });
        return { entityId: caseId, value: { id: caseId } };
      },
    );
    const incident = await prisma.disciplinaryIncident.findUniqueOrThrow({ where: { id: kase.incidentId } });
    await notifyStudent(incident.studentId, {
      type: "conduct.appeal.resolved",
      title: "Appeal decided",
      body: `Appeal outcome for ${kase.caseNumber}: ${parsed}`,
      linkUrl: `/students/${incident.studentId}?tab=conduct`,
      email: true,
    }).catch(() => undefined);
    return { ok: true, data: { id: caseId } };
  } catch (err) {
    return fail(err);
  }
}

export async function liftSanction(sanctionId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN");
    const parsed = z.string().trim().min(1, "A lift reason is required.").parse(reason);
    const before = await prisma.disciplinarySanction.findUniqueOrThrow({ where: { id: sanctionId } });
    await withAudit(
      { action: "conduct.sanction.lift", entityType: "DisciplinarySanction", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.disciplinarySanction.update({
          where: { id: sanctionId },
          data: { status: "LIFTED", completedAt: new Date() },
        });
        return { entityId: sanctionId, value: { id: sanctionId, reason: parsed } };
      },
    );
    return { ok: true, data: { id: sanctionId } };
  } catch (err) {
    return fail(err);
  }
}

export async function dismissIncident(incidentId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("DISCIPLINE_OFFICER", "ADMIN");
    const parsed = z.string().trim().min(1, "A dismissal reason is required.").parse(reason);
    const before = await prisma.disciplinaryIncident.findUniqueOrThrow({ where: { id: incidentId } });
    await withAudit(
      { action: "conduct.case.dismiss", entityType: "DisciplinaryIncident", roles: ["DISCIPLINE_OFFICER", "ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.disciplinaryIncident.update({
          where: { id: incidentId },
          data: { status: "DISMISSED", description: `${before.description}\n[Dismissed] ${parsed}` },
        });
        return { entityId: incidentId, value: { id: incidentId } };
      },
    );
    return { ok: true, data: { id: incidentId } };
  } catch (err) {
    return fail(err);
  }
}
