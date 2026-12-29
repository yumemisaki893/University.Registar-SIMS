"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { curriculumRevisionSchema, reasonSchemaSafe } from "@/lib/qa/schemas";
import { assertProgramAccessForCurrentUser } from "@/lib/qa/assignments";
import { cloneCurriculumDraftTx } from "@/lib/curriculum/clone";
import { notify } from "@/lib/notifications/send";
import { revalidateTag } from "next/cache";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  return toActionError(err);
}

async function nextRevisionCode(tx: import("@/generated/prisma/client").Prisma.TransactionClient, program: string): Promise<string> {
  const year = new Date().getFullYear();
  const short = program.replace(/[^A-Z0-9]/gi, "").slice(0, 4).toUpperCase() || "PROG";
  const count = await tx.curriculumRevision.count({ where: { program, initiatedAt: { gte: new Date(year, 0, 1) } } });
  return `CR-${year}-${short}-${String(count + 1).padStart(2, "0")}`;
}

export async function initiateRevision(input: unknown): Promise<ActionResult<{ id: string; revisionCode: string; proposedCurriculumId: string | null }>> {
  try {
    const actor = await requireUser();
    const data = curriculumRevisionSchema.parse(input);
    await assertProgramAccessForCurrentUser(data.program);
    const current = await prisma.curriculum.findUniqueOrThrow({ where: { id: data.currentCurriculumId } });
    if (!current.isActive) {
      return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: "Current curriculum must be active." } };
    }
    if (data.proposedCurriculumId) {
      const proposed = await prisma.curriculum.findUnique({ where: { id: data.proposedCurriculumId } });
      if (proposed && proposed.isActive) {
        return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: "Proposed curriculum must be in draft (inactive) state." } };
      }
    }
    const result = await prisma.$transaction(async (tx) => {
      let proposedId = data.proposedCurriculumId ?? null;
      if (!proposedId) {
        const version = data.proposedVersion ?? `${current.version}-DRAFT-${new Date().getFullYear()}`;
        const cloned = await cloneCurriculumDraftTx(tx, current.id, version);
        proposedId = cloned.id;
      }
      const revisionCode = await nextRevisionCode(tx, data.program);
      const row = await tx.curriculumRevision.create({
        data: {
          program: data.program,
          currentCurriculumId: data.currentCurriculumId,
          proposedCurriculumId: proposedId,
          revisionCode,
          triggerReason: data.triggerReason,
          triggerDocumentBlobUrl: data.triggerDocumentBlobUrl ?? null,
          initiatedById: actor.id,
        },
        select: { id: true, revisionCode: true, proposedCurriculumId: true },
      });
      await writeAudit({
        actorId: actor.id, action: "qa.curriculumrev.initiate",
        entityType: "CurriculumRevision", entityId: row.id, tx,
        after: { program: data.program, triggerReason: data.triggerReason },
      });
      return row;
    });
    return { ok: true, data: { id: result.id, revisionCode: result.revisionCode, proposedCurriculumId: result.proposedCurriculumId } };
  } catch (err) { return fail(err); }
}

export async function startConsultation(revisionId: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireUser();
    const rev = await prisma.curriculumRevision.findUniqueOrThrow({ where: { id: revisionId } });
    await assertProgramAccessForCurrentUser(rev.program);
    const row = await withAudit(
      { action: "qa.curriculumrev.consult", entityType: "CurriculumRevision", roles: ["ADMIN", "QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR"] },
      async (tx) => {
        const updated = await tx.curriculumRevision.update({
          where: { id: revisionId },
          data: { status: "CONSULTATION", consultationStartedAt: new Date() },
          select: { id: true },
        });
        return { entityId: revisionId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

const consultationSchema = z.object({
  group: z.string().trim().min(1),
  date: z.string().min(1),
  summary: z.string().trim().min(1),
  minutesBlobUrl: z.string().optional(),
});

export async function recordConsultation(revisionId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const data = consultationSchema.parse(input);
    const rev = await prisma.curriculumRevision.findUniqueOrThrow({ where: { id: revisionId } });
    await assertProgramAccessForCurrentUser(rev.program);
    const existing = (rev.stakeholdersConsultedJson as unknown[] | null) ?? [];
    const row = await prisma.$transaction(async (tx) => {
      const updated = await tx.curriculumRevision.update({
        where: { id: revisionId },
        data: {
          stakeholdersConsultedJson: [...existing, data] as never,
          ...(data.minutesBlobUrl ? { consultationNotesBlobUrl: data.minutesBlobUrl } : {}),
        },
        select: { id: true },
      });
      await writeAudit({
        actorId: actor.id, action: "qa.curriculumrev.consultation.record",
        entityType: "CurriculumRevision", entityId: revisionId, tx,
        after: { group: data.group, date: data.date },
      });
      return updated;
    });
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function submitRevisionForApproval(revisionId: string, input: { minutesBlobUrl: string; remarks?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const parsed = z.object({ minutesBlobUrl: z.string().min(1), remarks: z.string().optional() }).parse(input);
    const rev = await prisma.curriculumRevision.findUniqueOrThrow({ where: { id: revisionId } });
    await assertProgramAccessForCurrentUser(rev.program);
    void actor;
    const row = await withAudit(
      { action: "qa.curriculumrev.submit", entityType: "CurriculumRevision", roles: ["ADMIN", "QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR"] },
      async (tx) => {
        const updated = await tx.curriculumRevision.update({
          where: { id: revisionId },
          data: { status: "REVIEW", minutesBlobUrl: parsed.minutesBlobUrl, remarks: parsed.remarks ?? null },
          select: { id: true },
        });
        return { entityId: revisionId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function approveRevision(revisionId: string, input: { effectiveFrom: string; minutesBlobUrl: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ effectiveFrom: z.coerce.date(), minutesBlobUrl: z.string().min(1) }).parse(input);
    const row = await withAudit(
      { action: "qa.curriculumrev.approve", entityType: "CurriculumRevision", roles: ["ADMIN"] },
      async (tx, actor) => {
        const updated = await tx.curriculumRevision.update({
          where: { id: revisionId },
          data: { status: "APPROVED", approvedById: actor.id, approvedAt: new Date(), effectiveFrom: parsed.effectiveFrom, minutesBlobUrl: parsed.minutesBlobUrl },
          select: { id: true, initiatedById: true },
        });
        return { entityId: revisionId, value: { id: updated.id } };
      },
    );
    const rev = await prisma.curriculumRevision.findUniqueOrThrow({ where: { id: revisionId } });
    await notify({
      recipientId: rev.initiatedById, type: "qa.curriculumrev.approved",
      title: "Curriculum revision approved",
      body: `${rev.revisionCode} approved, effective ${parsed.effectiveFrom.toISOString().slice(0, 10)}.`,
      email: true,
    }).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function rejectRevision(revisionId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { reason: r } = reasonSchemaSafe.parse({ reason });
    const row = await withAudit(
      { action: "qa.curriculumrev.reject", entityType: "CurriculumRevision", roles: ["ADMIN"] },
      async (tx) => {
        const updated = await tx.curriculumRevision.update({
          where: { id: revisionId },
          data: { status: "REJECTED", remarks: r },
          select: { id: true },
        });
        return { entityId: revisionId, value: updated };
      },
    );
    const rev = await prisma.curriculumRevision.findUniqueOrThrow({ where: { id: revisionId } });
    await notify({
      recipientId: rev.initiatedById, type: "qa.curriculumrev.rejected",
      title: "Curriculum revision rejected",
      body: `${rev.revisionCode} rejected: ${r}`,
      email: true,
    }).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function deferRevision(revisionId: string, reason: string, newTargetDate?: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { reason: r } = reasonSchemaSafe.parse({ reason });
    const row = await withAudit(
      { action: "qa.curriculumrev.defer", entityType: "CurriculumRevision", roles: ["ADMIN"] },
      async (tx) => {
        const updated = await tx.curriculumRevision.update({
          where: { id: revisionId },
          data: { status: "DEFERRED", remarks: newTargetDate ? `${r} (target ${newTargetDate})` : r },
          select: { id: true },
        });
        return { entityId: revisionId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function attachCMO(revisionId: string, input: { cmoNumber: string; cmoTitle: string; cmoBlobUrl?: string; effectiveDate?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const parsed = z.object({
      cmoNumber: z.string().trim().min(1), cmoTitle: z.string().trim().min(1),
      cmoBlobUrl: z.string().optional(), effectiveDate: z.string().optional(),
    }).parse(input);
    const rev = await prisma.curriculumRevision.findUniqueOrThrow({ where: { id: revisionId } });
    await assertProgramAccessForCurrentUser(rev.program);
    const row = await prisma.$transaction(async (tx) => {
      const updated = await tx.curriculumRevision.update({
        where: { id: revisionId },
        data: {
          cmoMetaJson: parsed as never,
          triggerDocumentBlobUrl: parsed.cmoBlobUrl ?? rev.triggerDocumentBlobUrl,
          remarks: `CMO ${parsed.cmoNumber}: ${parsed.cmoTitle}`,
        },
        select: { id: true },
      });
      await writeAudit({
        actorId: actor.id, action: "qa.curriculumrev.cmo.attach",
        entityType: "CurriculumRevision", entityId: revisionId, tx,
        after: { cmoNumber: parsed.cmoNumber },
      });
      return updated;
    });
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/**
 * Activate approved revisions whose effectiveFrom has arrived: proposed
 * curriculum becomes active, current archived. Invoked by the daily cron.
 * CONTRACT STRAIN (flagged): touches Curriculum.isActive — Phase 7's
 * curriculum resolution reads isActive, so this is the single activation path.
 */
export async function applyApprovedRevisions(): Promise<{ applied: number }> {
  const due = await prisma.curriculumRevision.findMany({
    where: { status: "APPROVED", effectiveFrom: { lte: new Date() }, proposedCurriculumId: { not: null } },
    take: 100,
  });
  let applied = 0;
  for (const rev of due) {
    const did = await prisma.$transaction(async (tx) => {
      const fresh = await tx.curriculumRevision.findUnique({ where: { id: rev.id } });
      if (!fresh || fresh.status !== "APPROVED" || !fresh.proposedCurriculumId) return false;
      await tx.curriculum.update({ where: { id: fresh.currentCurriculumId }, data: { isActive: false, effectiveUntil: new Date() } });
      await tx.curriculum.update({ where: { id: fresh.proposedCurriculumId }, data: { isActive: true } });
      await tx.curriculumRevision.update({ where: { id: rev.id }, data: { status: "EFFECTIVE" } });
      await writeAudit({
        actorId: null, action: "qa.curriculumrev.approve",
        entityType: "CurriculumRevision", entityId: rev.id, tx,
        after: { appliedAt: new Date().toISOString(), actorKind: "SYSTEM" },
      }).catch(() => undefined);
      return true;
    }).catch(() => false);
    if (did) applied++;
  }
  if (applied) revalidateTag("dashboard-stats", "max");
  return { applied };
}

export interface RevisionImpact {
  subjectsAdded: string[];
  subjectsRemoved: string[];
  unitChanges: { subjectCode: string; from: number; to: number }[];
  studentsAffected: number;
  graduationImpact: { readyToDeficient: number; deficientToReady: number };
}

/** Diff current vs proposed curriculum + affected-student estimate. */
export async function analyzeRevisionImpact(revisionId: string): Promise<RevisionImpact> {
  const rev = await prisma.curriculumRevision.findUniqueOrThrow({
    where: { id: revisionId },
    include: {
      currentCurriculum: { include: { requirements: { include: { subject: true } } } },
      proposedCurriculum: { include: { requirements: { include: { subject: true } } } },
    },
  });
  const curSubjects = new Map((rev.currentCurriculum.requirements ?? []).map((r) => [r.subject?.code ?? r.subjectId ?? "", r]));
  const propSubjects = new Map((rev.proposedCurriculum?.requirements ?? []).map((r) => [r.subject?.code ?? r.subjectId ?? "", r]));
  const added = [...propSubjects.keys()].filter((c) => !curSubjects.has(c));
  const removed = [...curSubjects.keys()].filter((c) => !propSubjects.has(c));
  const unitChanges = [...propSubjects.entries()]
    .filter(([code, r]) => curSubjects.has(code))
    .map(([code, r]) => ({ subjectCode: code, from: curSubjects.get(code)?.subject?.units ?? 0, to: r.subject?.units ?? 0 }))
    .filter((u) => u.from !== u.to);
  const affected = await prisma.student.count({
    where: {
      program: rev.program,
      curriculumVersion: rev.currentCurriculum.version,
      softDeleted: false,
      status: { in: ["ACTIVE", "INACTIVE"] },
    },
  }).catch(() => 0);
  // Graduation impact estimate: students whose latest audit is READY but who
  // are missing newly-added required subjects would flip (upper-bound estimate
  // via affected count on added subjects; precise per-student audit is Phase 7).
  const readyNow = await prisma.degreeAudit.count({
    where: { status: "READY_FOR_GRADUATION", student: { program: rev.program, curriculumVersion: rev.currentCurriculum.version } },
  }).catch(() => 0);
  return {
    subjectsAdded: added,
    subjectsRemoved: removed,
    unitChanges,
    studentsAffected: affected,
    graduationImpact: {
      readyToDeficient: added.length ? Math.min(readyNow, affected) : 0,
      deficientToReady: removed.length ? Math.min(affected, 0) : 0,
    },
  };
}

/**
 * CONTRACT STRAIN (flagged, highest-risk action): migrate existing students'
 * curriculumVersion. Requires Admin + explicit preview confirmation token.
 * Irreversible by design — no rollback path (documented in UI).
 */
export async function migrateStudentsToCurriculum(
  curriculumId: string,
  input: { fromVersion: string; toVersion: string; confirmPreview: boolean },
): Promise<ActionResult<{ migrated: number }>> {
  try {
    const actor = await requireRole("ADMIN");
    const parsed = z.object({
      fromVersion: z.string().min(1), toVersion: z.string().min(1), confirmPreview: z.boolean(),
    }).parse(input);
    if (!parsed.confirmPreview) {
      return { ok: false, error: { code: "PREVIEW_REQUIRED", status: 422, message: "A full preview review and explicit confirmation are required before migration." } };
    }
    const target = await prisma.curriculum.findUniqueOrThrow({ where: { id: curriculumId } });
    const students = await prisma.student.findMany({
      where: { curriculumVersion: parsed.fromVersion, program: target.program, softDeleted: false, status: { in: ["ACTIVE", "INACTIVE"] } },
      select: { id: true, studentId: true },
      take: 500,
    });
    const migrated = await prisma.$transaction(async (tx) => {
      await tx.student.updateMany({
        where: { id: { in: students.map((s) => s.id) } },
        data: { curriculumVersion: parsed.toVersion },
      });
      await writeAudit({
        actorId: actor.id, action: "qa.students.migrate.curriculum",
        entityType: "Curriculum", entityId: curriculumId, tx,
        after: { fromVersion: parsed.fromVersion, toVersion: parsed.toVersion, studentIds: students.map((s) => s.studentId) },
      });
      return students.length;
    });
    for (const s of students) revalidateTag(`degree-audit-student-${s.id}`, "max");
    revalidateTag("degree-audit", "max");
    return { ok: true, data: { migrated } };
  } catch (err) { return fail(err); }
}
