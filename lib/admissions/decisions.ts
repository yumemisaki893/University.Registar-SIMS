"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { writeAudit } from "@/lib/audit/log";
import { decisionSchema, reasonSchema } from "@/lib/admissions/schemas";
import { computeApplicationCompleteness } from "@/lib/admissions/application";
import { generateOfferInternal } from "@/lib/admissions/offers";
import { addToWaitlistTx } from "@/lib/admissions/waitlist";
import { notifyApplicant } from "@/lib/admissions/communications";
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

export interface DecisionEligibility {
  readyForDecision: boolean;
  blockers: string[];
  recommendedDecision?: "ADMIT" | "REJECT";
  quotaRemaining: number;
  scoreThresholdMet: boolean;
  interviewRecommendation?: string;
}

/** Pure-ish eligibility over current DB state (docs, exam, interview, quota). */
export async function computeDecisionEligibility(applicationId: string): Promise<DecisionEligibility> {
  const app = await prisma.application.findUniqueOrThrow({
    where: { id: applicationId },
    include: { examScores: { include: { exam: { select: { passingScore: true, resultsReleasedAt: true } } } }, interviews: true },
  });
  const blockers: string[] = [];
  const completeness = await computeApplicationCompleteness(applicationId);
  if (completeness.missing.length) blockers.push(`Missing documents: ${completeness.missing.join(", ")}`);
  const released = app.examScores.filter((s) => s.releasedAt && s.exam.resultsReleasedAt);
  const bestScore = released.length ? Math.max(...released.map((s) => s.totalScore)) : null;
  const passing = released.length ? released.some((s) => s.totalScore >= s.exam.passingScore) : false;
  if (!released.length) blockers.push("Entrance exam results not released");
  const completedInterview = app.interviews.find((i) => i.status === "COMPLETED");
  if (!completedInterview) blockers.push("Interview not completed");
  const recommendation = completedInterview?.recommendation ?? undefined;
  const slot = await prisma.programSlot.findFirst({
    where: { cycleId: app.cycleId, program: app.program, yearLevel: app.yearLevel },
    select: { quota: true },
  });
  const admitted = await prisma.application.count({
    where: {
      cycleId: app.cycleId, program: app.program,
      offer: { isNot: { revokedAt: null } },
    },
  });
  const quotaRemaining = slot ? Math.max(0, slot.quota - admitted) : 999;
  if (slot && quotaRemaining === 0) blockers.push("Program quota full");
  const readyForDecision = blockers.length === 0;
  let recommendedDecision: DecisionEligibility["recommendedDecision"];
  if (readyForDecision) {
    recommendedDecision = passing && recommendation !== "NOT_RECOMMEND" ? "ADMIT" : "REJECT";
  }
  return {
    readyForDecision,
    blockers,
    recommendedDecision,
    quotaRemaining,
    scoreThresholdMet: passing,
    interviewRecommendation: recommendation,
  };
}

/** Record one decision. Handles status transitions, offer/waitlist side effects. */
export async function recordDecisionInternal(input: {
  applicationId: string;
  decision: z.infer<typeof decisionSchema>["decision"];
  rationale: string;
  conditions: string | null;
  targetProgram?: string;
  override: boolean;
  actorId: string;
  actorRole: string;
  viaBatch?: boolean;
}): Promise<{ decisionId: string }> {
  const app = await prisma.application.findUniqueOrThrow({
    where: { id: input.applicationId },
    include: { applicant: true, cycle: true, decisions: { orderBy: { decidedAt: "desc" }, take: 3 } },
  });
  const last = app.decisions.find((d) => !d.revokedAt);
  if (last && last.decision !== "DEFER") {
    const e = new Error("A decision already exists for this application (only DEFER allows a follow-up decision).");
    Object.assign(e, { code: "DECISION_EXISTS", status: 409 });
    throw e;
  }
  if (input.decision === "ADMIT" || input.decision === "CONDITIONAL_ADMIT") {
    const slot = await prisma.programSlot.findFirst({
      where: { cycleId: app.cycleId, program: app.program, yearLevel: app.yearLevel },
      select: { quota: true },
    });
    if (slot) {
      const admitted = await prisma.application.count({
        where: { cycleId: app.cycleId, program: app.program, offer: { isNot: { revokedAt: null } } },
      });
      if (admitted >= slot.quota && !input.override) {
        const e = new Error("QUOTA_FULL");
        Object.assign(e, { code: "QUOTA_FULL", status: 409 });
        throw e;
      }
      if (admitted >= slot.quota && input.override && input.actorRole !== "ADMIN") {
        const e = new Error("Only Admin may override a full quota.");
        Object.assign(e, { code: "FORBIDDEN", status: 403 });
        throw e;
      }
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    const decision = await tx.admissionDecision.create({
      data: {
        applicationId: input.applicationId,
        decision: input.decision,
        rationale: input.rationale,
        conditions: input.conditions,
        decidedById: input.actorId,
        notes: input.override ? "Quota override applied by Admin." : null,
      },
      select: { id: true },
    });
    const base = { decision: input.decision, rationale: input.rationale, override: input.override, viaBatch: !!input.viaBatch };
    switch (input.decision) {
      case "REJECT":
        await tx.application.update({ where: { id: app.id }, data: { status: "REJECTED" } });
        break;
      case "WAITLIST": {
        await tx.application.update({ where: { id: app.id }, data: { status: "WAITLISTED" } });
        await addToWaitlistTx(tx, app.id, input.actorId);
        break;
      }
      case "DEFER":
        await tx.application.update({ where: { id: app.id }, data: { status: "FOR_DECISION" } });
        break;
      case "ADMIT":
      case "CONDITIONAL_ADMIT":
        await tx.application.update({ where: { id: app.id }, data: { status: "FOR_DECISION" } });
        break;
      case "TRANSFER_TO_ANOTHER_PROGRAM": {
        // New application in target program; original rejected with cross-reference.
        const { nextApplicationNumber } = await import("@/lib/admissions/application");
        const applicationNumber = await nextApplicationNumber(tx, app.cycle);
        await tx.application.create({
          data: {
            applicantId: app.applicantId, cycleId: app.cycleId, applicationNumber,
            applicantType: app.applicantType, program: input.targetProgram!, yearLevel: app.yearLevel,
            status: "FOR_DECISION",
            snapshotJson: { transferredFrom: app.applicationNumber } as never,
          },
        });
        await tx.application.update({ where: { id: app.id }, data: { status: "REJECTED" } });
        break;
      }
    }
    await writeAudit({
      actorId: input.actorId,
      action: input.decision === "TRANSFER_TO_ANOTHER_PROGRAM" ? "admissions.decision.transfer_program" : "admissions.decision.record",
      entityType: "AdmissionDecision", entityId: decision.id, tx,
      after: { ...base, applicationId: app.id, applicationNumber: app.applicationNumber },
    }).catch(() => undefined);
    return decision;
  });

  // Side effects after commit.
  if (input.decision === "ADMIT" || input.decision === "CONDITIONAL_ADMIT") {
    await generateOfferInternal({
      applicationId: app.id,
      actorId: input.actorId,
      expiresAt: app.cycle.acceptanceBy,
      conditions: input.decision === "CONDITIONAL_ADMIT" ? input.conditions : null,
      reservationFeeAmount: app.cycle.applicationFeeAmount?.toFixed(2) ?? null,
    }).catch(() => undefined);
  } else if (input.decision === "REJECT") {
    await notifyApplicant(app.applicantId, "application.decision_reject", {
      title: "Admission decision",
      body: `Thank you for applying to ${app.program}. We are unable to offer you admission this cycle.`,
    }).catch(() => undefined);
  } else if (input.decision === "WAITLIST") {
    const entry = await prisma.waitlistEntry.findUnique({ where: { applicationId: app.id } }).catch(() => null);
    await notifyApplicant(app.applicantId, "application.decision_waitlist", {
      title: "Waitlist notification",
      body: `You have been placed on the waitlist for ${app.program}${entry ? ` at position ${entry.position}` : ""}. We will notify you if a slot opens.`,
    }).catch(() => undefined);
  }
  revalidateTag("admissions-yield", "max");
  return { decisionId: result.id };
}

export async function recordDecision(applicationId: string, input: unknown): Promise<ActionResult<{ decisionId: string }>> {
  try {
    const actor = await requireRole("ADMIN", "ADMISSIONS_OFFICER");
    const data = decisionSchema.parse(input);
    const result = await recordDecisionInternal({
      applicationId,
      decision: data.decision,
      rationale: data.rationale,
      conditions: data.conditions ?? null,
      targetProgram: data.targetProgram,
      override: data.override,
      actorId: actor.id,
      actorRole: actor.role,
    });
    return { ok: true, data: result };
  } catch (err) { return fail(err); }
}

/** Batch decision with preview count. Cap 500. Admin only. */
const batchFilterSchema = z.object({
  cycleId: z.string().min(1),
  program: z.string().optional(),
  minScore: z.coerce.number().optional(),
  interviewRecommendation: z.enum(["STRONGLY_RECOMMEND", "RECOMMEND", "NEUTRAL", "NOT_RECOMMEND"]).optional(),
});

export async function batchDecisionPreview(filter: unknown): Promise<ActionResult<{ count: number; applicationIds: string[] }>> {
  try {
    await requireRole("ADMIN", "ADMISSIONS_OFFICER");
    const f = batchFilterSchema.parse(filter);
    const apps = await prisma.application.findMany({
      where: {
        cycleId: f.cycleId,
        ...(f.program ? { program: f.program } : {}),
        status: { in: ["FOR_DECISION", "INTERVIEW_COMPLETED", "EXAM_COMPLETED", "UNDER_REVIEW"] },
        ...(f.minScore !== undefined ? { examScores: { some: { totalScore: { gte: f.minScore }, releasedAt: { not: null } } } } : {}),
        ...(f.interviewRecommendation ? { interviews: { some: { recommendation: f.interviewRecommendation, status: "COMPLETED" } } } : {}),
      },
      select: { id: true },
      take: 501,
    });
    return { ok: true, data: { count: Math.min(apps.length, 500), applicationIds: apps.slice(0, 500).map((a) => a.id) } };
  } catch (err) { return fail(err); }
}

export async function batchDecision(filter: unknown, decisionInput: unknown): Promise<ActionResult<{ applied: number; failed: number }>> {
  try {
    const actor = await requireRole("ADMIN");
    const f = batchFilterSchema.parse(filter);
    const data = decisionSchema.parse(decisionInput);
    const preview = await batchDecisionPreview(f);
    if (!preview.ok) return preview as never;
    let applied = 0;
    let failed = 0;
    for (const id of preview.data.applicationIds) {
      try {
        await recordDecisionInternal({
          applicationId: id, decision: data.decision, rationale: data.rationale,
          conditions: data.conditions ?? null, targetProgram: data.targetProgram,
          override: data.override, actorId: actor.id, actorRole: actor.role, viaBatch: true,
        });
        applied++;
      } catch { failed++; }
    }
    await writeAudit({
      actorId: actor.id, action: "admissions.decision.batch", entityType: "Application", entityId: null,
      after: { filter: f, decision: data.decision, applied, failed },
    }).catch(() => undefined);
    return { ok: true, data: { applied, failed } };
  } catch (err) { return fail(err); }
}

export async function revokeDecision(decisionId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { reason: r } = reasonSchema.parse({ reason });
    const actor = await requireRole("ADMIN");
    const decision = await prisma.admissionDecision.findUniqueOrThrow({
      where: { id: decisionId },
      include: { application: { include: { offer: true } } },
    });
    if (decision.application.offer?.acceptedAt) {
      return { ok: false, error: { code: "OFFER_ACCEPTED_LOCKED", status: 409, message: "Cannot revoke a decision whose offer was accepted." } };
    }
    await prisma.$transaction(async (tx) => {
      await tx.admissionDecision.update({ where: { id: decisionId }, data: { revokedAt: new Date(), revokedReason: r } });
      await tx.application.updateMany({
        where: { id: decision.applicationId },
        data: { status: "UNDER_REVIEW" },
      });
      await writeAudit({
        actorId: actor.id, action: "admissions.decision.revoke", entityType: "AdmissionDecision", entityId: decisionId, tx,
        after: { reason: r },
      });
    });
    return { ok: true, data: { id: decisionId } };
  } catch (err) { return fail(err); }
}
