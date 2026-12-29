"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { ForbiddenError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { ethicsAdverseEventSchema, ethicsAmendmentSchema, ethicsApplicationSchema, ethicsContinuingReviewSchema } from "@/lib/research/schemas";
import { RESEARCH_DIRECTOR_ROLES, coded, fail, sanitizeRichText, type ActionResult } from "@/lib/research/shared";
import { nextSequence, pad5 } from "@/lib/continuing/shared";
import { notify } from "@/lib/notifications/send";
import { logReadAccess } from "@/lib/governance/read-log";
import { revalidateTag } from "next/cache";

const CHAIR_ROLES = ["IRB_CHAIR", "ADMIN"] as const;

async function assertChair(actor: { role: string }) {
  if (!(CHAIR_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("IRB_CHAIR or ADMIN required.");
}

async function notifyUser(userId: string | null | undefined, type: string, title: string, body: string, linkUrl: string) {
  if (!userId) return;
  await notify({ recipientId: userId, type, title, body, linkUrl }).catch(() => undefined);
}

async function facultyUserId(facultyId: string | null | undefined): Promise<string | null> {
  if (!facultyId) return null;
  const f = await prisma.faculty.findUnique({ where: { id: facultyId }, select: { userId: true } }).catch(() => null);
  return f?.userId ?? null;
}

export async function submitEthicsApplication(input: unknown): Promise<ActionResult<{ id: string; protocolNumber: string }>> {
  try {
    const data = ethicsApplicationSchema.parse(input);
    const actor = await requireUser();
    const year = new Date().getFullYear();
    const row = await withAudit(
      { action: "research.irb.submit", entityType: "EthicsReviewApplication", roles: ["RESEARCH_DIRECTOR", "ADMIN", "FACULTY", "STUDENT"] },
      async (tx) => {
        const seq = await nextSequence(tx, `irb-${year}`);
        const protocolNumber = `UA-IRB-${year}-${pad5(seq)}`;
        const created = await tx.ethicsReviewApplication.create({
          data: {
            protocolNumber, title: data.title, projectId: data.projectId ?? null,
            submittedById: actor.id, submittedByType: data.submittedByType,
            submissionBlobUrl: data.submissionBlobUrl, consentFormBlobUrl: data.consentFormBlobUrl ?? null,
            participantCount: data.participantCount ?? null,
            populationJson: data.populationJson as never,
            riskLevel: data.riskLevel, reviewType: data.reviewType,
          },
          select: { id: true, protocolNumber: true },
        });
        if (data.projectId) {
          await tx.researchProject.update({ where: { id: data.projectId }, data: { ethicsApprovalId: created.id } }).catch(() => undefined);
        }
        return { entityId: created.id, value: created };
      },
    );
    const chairs = await prisma.user.findMany({ where: { role: { in: ["IRB_CHAIR", "ADMIN"] } }, select: { id: true } }).catch(() => []);
    for (const c of chairs) {
      await notifyUser(c.id, "research.irb.submitted", "New IRB application", `${row.protocolNumber}: ${data.title}`, `/irb/applications/${row.id}`).catch(() => undefined);
    }
    revalidateTag("irb-queue", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function screenApplication(applicationId: string, input: { assignForFullReview: boolean; screeningNotes?: string; primaryReviewerId?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ assignForFullReview: z.boolean(), screeningNotes: z.string().trim().optional(), primaryReviewerId: z.string().optional() }).parse(input);
    const actor = await requireUser();
    await assertChair(actor);
    const row = await withAudit(
      { action: "research.irb.screen", entityType: "EthicsReviewApplication", roles: [...CHAIR_ROLES] },
      async (tx) => {
        const updated = await tx.ethicsReviewApplication.update({
          where: { id: applicationId },
          data: {
            status: parsed.assignForFullReview ? "SCREENED" : "SCREENING_DEFERRED",
            screenedAt: new Date(), screenedById: actor.id, screeningNotes: parsed.screeningNotes ?? null,
            ...(parsed.primaryReviewerId ? { primaryReviewerId: parsed.primaryReviewerId } : {}),
          },
          select: { id: true, submittedById: true, protocolNumber: true },
        });
        return { entityId: applicationId, value: { id: updated.id } };
      },
    );
    const app = await prisma.ethicsReviewApplication.findUnique({ where: { id: applicationId }, select: { submittedById: true, protocolNumber: true } }).catch(() => null);
    if (app) await notifyUser(app.submittedById, "research.irb.screened", "IRB screening update", `${app.protocolNumber} was ${parsed.assignForFullReview ? "screened and assigned for review" : "deferred at screening"}.`, `/irb/applications/${applicationId}`);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function assignReviewers(applicationId: string, reviewerIds: string[]): Promise<ActionResult<{ id: string }>> {
  try {
    const ids = z.array(z.string().min(1)).min(1).parse(reviewerIds);
    const actor = await requireUser();
    await assertChair(actor);
    const row = await withAudit(
      { action: "research.irb.reviewers.assign", entityType: "EthicsReviewApplication", roles: [...CHAIR_ROLES] },
      async (tx) => {
        const faculty = await tx.faculty.findMany({ where: { id: { in: ids } }, select: { id: true, isIRBMember: true } });
        const notMembers = faculty.filter((f) => !f.isIRBMember).map((f) => f.id);
        const missing = ids.filter((id) => !faculty.some((f) => f.id === id));
        if (missing.length) throw coded("FACULTY_NOT_FOUND", 422, `Unknown faculty id(s): ${missing.join(", ")}`);
        if (notMembers.length) throw coded("NOT_IRB_MEMBER", 422, "Reviewers must be flagged Faculty.isIRBMember.");
        const updated = await tx.ethicsReviewApplication.update({
          where: { id: applicationId },
          data: { assignedReviewersJson: ids as never, primaryReviewerId: ids[0] ?? null, status: "ASSIGNED" },
          select: { id: true },
        });
        return { entityId: applicationId, value: updated };
      },
    );
    for (const fid of ids) {
      const uid = await facultyUserId(fid);
      await notifyUser(uid, "research.irb.reviewer.assigned", "IRB review assigned", "You were assigned to review an ethics application.", `/irb/applications/${applicationId}`);
    }
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function scheduleBoardMeeting(applicationId: string, input: { meetingScheduledAt: string | Date; meetingNotes?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ meetingScheduledAt: z.coerce.date(), meetingNotes: z.string().trim().optional() }).parse(input);
    const actor = await requireUser();
    await assertChair(actor);
    const row = await withAudit(
      { action: "research.irb.meeting.schedule", entityType: "EthicsReviewApplication", roles: [...CHAIR_ROLES] },
      async (tx) => {
        const updated = await tx.ethicsReviewApplication.update({
          where: { id: applicationId },
          data: { meetingScheduledAt: parsed.meetingScheduledAt, meetingNotes: parsed.meetingNotes ?? null, status: "MEETING_SCHEDULED" },
          select: { id: true },
        });
        return { entityId: applicationId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordDecision(applicationId: string, input: { decision: string; conditions?: string; approvalValidUntil?: string | Date; annualReviewDueAt?: string | Date }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({
      decision: z.enum(["APPROVE", "APPROVE_WITH_CONDITIONS", "DEFER", "REJECT", "SUSPEND", "TERMINATE", "WITHDRAW"]),
      conditions: z.string().trim().optional(),
      approvalValidUntil: z.coerce.date().optional(),
      annualReviewDueAt: z.coerce.date().optional(),
    }).parse(input);
    if (parsed.decision === "APPROVE" && !parsed.approvalValidUntil) {
      return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: "approvalValidUntil is required for APPROVE decisions." } };
    }
    if (parsed.decision !== "APPROVE" && parsed.decision !== "WITHDRAW" && !parsed.conditions?.trim()) {
      return { ok: false, error: { code: "CONDITIONS_REQUIRED", status: 422, message: `conditions are required for ${parsed.decision} decisions.` } };
    }
    const actor = await requireUser();
    if (!(CHAIR_ROLES as readonly string[]).includes(actor.role) && !(RESEARCH_DIRECTOR_ROLES as readonly string[]).includes(actor.role)) {
      throw new ForbiddenError("IRB_CHAIR, RESEARCH_DIRECTOR, or ADMIN required.");
    }
    const statusMap: Record<string, string> = {
      APPROVE: "APPROVED", APPROVE_WITH_CONDITIONS: "APPROVED_WITH_CONDITIONS", DEFER: "DEFERRED",
      REJECT: "REJECTED", SUSPEND: "SUSPENDED", TERMINATE: "TERMINATED", WITHDRAW: "WITHDRAWN",
    };
    const row = await withAudit(
      { action: "research.irb.decision", entityType: "EthicsReviewApplication", roles: ["IRB_CHAIR", "ADMIN", "RESEARCH_DIRECTOR"] },
      async (tx) => {
        const updated = await tx.ethicsReviewApplication.update({
          where: { id: applicationId },
          data: {
            decision: parsed.decision as never, decisionDate: new Date(), decisionById: actor.id,
            conditions: parsed.conditions ?? null,
            status: statusMap[parsed.decision] as never,
            approvalValidUntil: parsed.approvalValidUntil ?? null,
            annualReviewDueAt: parsed.annualReviewDueAt ?? (parsed.approvalValidUntil ? new Date(parsed.approvalValidUntil.getTime() - 30 * 86400000) : null),
            expiresAt: parsed.approvalValidUntil ?? null,
          },
          select: { id: true, submittedById: true, protocolNumber: true },
        });
        return { entityId: applicationId, value: { id: updated.id } };
      },
    );
    const app = await prisma.ethicsReviewApplication.findUnique({ where: { id: applicationId }, select: { submittedById: true, protocolNumber: true } }).catch(() => null);
    if (app) await notifyUser(app.submittedById, "research.irb.decision.recorded", "IRB decision recorded", `${app.protocolNumber}: ${parsed.decision.replace(/_/g, " ")}${parsed.conditions ? ` — ${parsed.conditions}` : ""}`, `/irb/applications/${applicationId}`);
    revalidateTag("irb-queue", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function withdrawApplication(applicationId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(3) }).parse({ reason });
    const actor = await requireUser();
    const app = await prisma.ethicsReviewApplication.findUniqueOrThrow({ where: { id: applicationId } });
    if (app.submittedById !== actor.id && !(CHAIR_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("Only the applicant or IRB_CHAIR may withdraw.");
    if (app.decision) throw coded("ALREADY_DECIDED", 409, "Application already has a decision and cannot be withdrawn.");
    const row = await withAudit(
      { action: "research.irb.withdraw", entityType: "EthicsReviewApplication", roles: ["IRB_CHAIR", "ADMIN", "RESEARCH_DIRECTOR", "FACULTY", "STUDENT"] },
      async (tx) => {
        const updated = await tx.ethicsReviewApplication.update({
          where: { id: applicationId },
          data: { status: "WITHDRAWN", screeningNotes: parsed.reason },
          select: { id: true },
        });
        return { entityId: applicationId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function submitAmendment(applicationId: string, input: unknown): Promise<ActionResult<{ id: string; amendmentNumber: number }>> {
  try {
    const data = ethicsAmendmentSchema.parse(input);
    const actor = await requireUser();
    const app = await prisma.ethicsReviewApplication.findUniqueOrThrow({ where: { id: applicationId } });
    if (app.submittedById !== actor.id) throw new ForbiddenError("Only the applicant may submit amendments.");
    if (!["APPROVED", "APPROVED_WITH_CONDITIONS"].includes(app.status)) throw coded("NOT_APPROVED", 409, "Amendments require an APPROVED or APPROVED_WITH_CONDITIONS application.");
    const row = await withAudit(
      { action: "research.irb.amendment.submit", entityType: "EthicsAmendment", roles: ["RESEARCH_DIRECTOR", "ADMIN", "FACULTY", "STUDENT"] },
      async (tx) => {
        const amendmentNumber = app.amendmentsCount + 1;
        const created = await tx.ethicsAmendment.create({
          data: {
            applicationId, amendmentNumber, description: data.description, changeType: data.changeType,
            justification: data.justification, amendedDocBlobUrl: data.amendedDocBlobUrl,
          },
          select: { id: true, amendmentNumber: true },
        });
        await tx.ethicsReviewApplication.update({ where: { id: applicationId }, data: { amendmentsCount: amendmentNumber } });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function reviewAmendment(amendmentId: string, input: { decision: string; decisionNotes?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ decision: z.enum(["APPROVE", "APPROVE_WITH_CONDITIONS", "DEFER", "REJECT"]), decisionNotes: z.string().trim().optional() }).parse(input);
    const actor = await requireUser();
    await assertChair(actor);
    const row = await withAudit(
      { action: "research.irb.amendment.review", entityType: "EthicsAmendment", roles: [...CHAIR_ROLES] },
      async (tx) => {
        const updated = await tx.ethicsAmendment.update({
          where: { id: amendmentId },
          data: { decision: parsed.decision as never, decisionDate: new Date(), decisionNotes: parsed.decisionNotes ?? null },
          select: { id: true, applicationId: true },
        });
        return { entityId: amendmentId, value: { id: updated.id } };
      },
    );
    const amendment = await prisma.ethicsAmendment.findUnique({ where: { id: amendmentId }, include: { application: { select: { submittedById: true, protocolNumber: true } } } }).catch(() => null);
    if (amendment) await notifyUser(amendment.application.submittedById, "research.irb.amendment.decision", "IRB amendment decided", `${amendment.application.protocolNumber} amendment ${parsed.decision.replace(/_/g, " ")}.`, `/irb/applications/${amendment.applicationId}`);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function submitContinuingReview(applicationId: string, input: unknown): Promise<ActionResult<{ id: string; reviewNumber: number }>> {
  try {
    const data = ethicsContinuingReviewSchema.parse(input);
    const actor = await requireUser();
    const app = await prisma.ethicsReviewApplication.findUniqueOrThrow({ where: { id: applicationId } });
    if (app.submittedById !== actor.id) throw new ForbiddenError("Only the applicant may submit continuing reviews.");
    const row = await withAudit(
      { action: "research.irb.continuing.submit", entityType: "EthicsContinuingReview", roles: ["RESEARCH_DIRECTOR", "ADMIN", "FACULTY", "STUDENT"] },
      async (tx) => {
        const reviewNumber = app.continuingReviews + 1;
        const created = await tx.ethicsContinuingReview.create({
          data: {
            applicationId, reviewNumber,
            dueAt: app.annualReviewDueAt ?? new Date(),
            submittedAt: new Date(), submittedDocBlobUrl: data.submittedDocBlobUrl ?? null,
            participantProgressUpdate: data.participantProgressUpdate ? sanitizeRichText(data.participantProgressUpdate) : null,
            adverseEventCount: data.adverseEventCount,
          },
          select: { id: true, reviewNumber: true },
        });
        await tx.ethicsReviewApplication.update({ where: { id: applicationId }, data: { continuingReviews: reviewNumber, lastAnnualReviewAt: new Date() } });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordContinuingReviewDecision(continuingReviewId: string, input: { decision: string; decisionNotes?: string; nextReviewDueAt?: string | Date }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ decision: z.enum(["APPROVE", "APPROVE_WITH_CONDITIONS", "DEFER", "REJECT", "SUSPEND", "TERMINATE"]), decisionNotes: z.string().trim().optional(), nextReviewDueAt: z.coerce.date().optional() }).parse(input);
    const actor = await requireUser();
    await assertChair(actor);
    const row = await withAudit(
      { action: "research.irb.continuing.decision", entityType: "EthicsContinuingReview", roles: [...CHAIR_ROLES] },
      async (tx) => {
        const updated = await tx.ethicsContinuingReview.update({
          where: { id: continuingReviewId },
          data: { decision: parsed.decision as never, decisionDate: new Date(), decisionNotes: parsed.decisionNotes ?? null, nextReviewDueAt: parsed.nextReviewDueAt ?? null },
          select: { id: true, applicationId: true },
        });
        if (parsed.nextReviewDueAt) {
          await tx.ethicsReviewApplication.update({ where: { id: updated.applicationId }, data: { annualReviewDueAt: parsed.nextReviewDueAt } });
        }
        return { entityId: continuingReviewId, value: { id: updated.id } };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function reportAdverseEvent(applicationId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = ethicsAdverseEventSchema.parse(input);
    const actor = await requireUser();
    const app = await prisma.ethicsReviewApplication.findUniqueOrThrow({ where: { id: applicationId } });
    const faculty = await prisma.faculty.findFirst({ where: { userId: actor.id }, select: { isIRBMember: true } }).catch(() => null);
    if (app.submittedById !== actor.id && !faculty?.isIRBMember && !(CHAIR_ROLES as readonly string[]).includes(actor.role)) {
      throw new ForbiddenError("Only the applicant or an IRB member may report adverse events.");
    }
    const row = await withAudit(
      { action: "research.irb.adverse.report", entityType: "EthicsAdverseEvent", roles: ["IRB_CHAIR", "ADMIN", "RESEARCH_DIRECTOR", "FACULTY", "STUDENT", "IRB_MEMBER"] },
      async (tx) => {
        const created = await tx.ethicsAdverseEvent.create({
          data: {
            applicationId, occurredAt: data.occurredAt, reportedById: actor.id,
            severity: data.severity, relationship: data.relationship, description: data.description,
            actionTaken: data.actionTaken ?? null, participantImpact: data.participantImpact ?? null,
          },
          select: { id: true },
        });
        await tx.ethicsReviewApplication.update({ where: { id: applicationId }, data: { adverseEvents: { increment: 1 } } }).catch(() => undefined);
        return { entityId: created.id, value: created };
      },
    );
    const chairs = await prisma.user.findMany({ where: { role: { in: ["IRB_CHAIR", "ADMIN"] } }, select: { id: true } }).catch(() => []);
    for (const c of chairs) {
      await notifyUser(c.id, "research.irb.adverse.reported", "Adverse event reported", `${app.protocolNumber}: ${data.severity} event.`, `/irb/applications/${applicationId}`);
    }
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordBoardResponse(adverseEventId: string, input: { boardResponse: string; reportedToBoardAt?: string | Date }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ boardResponse: z.string().trim().min(5), reportedToBoardAt: z.coerce.date().optional() }).parse(input);
    const actor = await requireUser();
    await assertChair(actor);
    const row = await withAudit(
      { action: "research.irb.adverse.response", entityType: "EthicsAdverseEvent", roles: [...CHAIR_ROLES] },
      async (tx) => {
        const updated = await tx.ethicsAdverseEvent.update({
          where: { id: adverseEventId },
          data: { boardResponse: parsed.boardResponse, reportedToBoardAt: parsed.reportedToBoardAt ?? new Date() },
          select: { id: true },
        });
        return { entityId: adverseEventId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function resolveAdverseEvent(adverseEventId: string, input: { resolutionNotes: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ resolutionNotes: z.string().trim().min(5) }).parse(input);
    const actor = await requireUser();
    await assertChair(actor);
    const row = await withAudit(
      { action: "research.irb.adverse.resolve", entityType: "EthicsAdverseEvent", roles: [...CHAIR_ROLES] },
      async (tx) => {
        const updated = await tx.ethicsAdverseEvent.update({
          where: { id: adverseEventId },
          data: { resolvedAt: new Date(), resolutionNotes: parsed.resolutionNotes },
          select: { id: true },
        });
        return { entityId: adverseEventId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/** Daily sweep: expiry + continuing-review reminders (IRB_EXPIRY_REMINDER_DAYS, default 60). */
export async function runIrbSweep(): Promise<{ expired: number; reminded: number }> {
  const days = Number(process.env.IRB_EXPIRY_REMINDER_DAYS ?? 60) || 60;
  const horizon = new Date(Date.now() + days * 86400000);
  const expiring = await prisma.ethicsReviewApplication.findMany({
    where: { status: { in: ["APPROVED", "APPROVED_WITH_CONDITIONS"] }, approvalValidUntil: { lte: horizon, gte: new Date() } },
    take: 500,
  }).catch(() => []);
  let reminded = 0;
  for (const app of expiring) {
    await notifyUser(app.submittedById, "research.irb.expiring", "IRB approval expiring soon", `${app.protocolNumber} approval expires ${app.approvalValidUntil?.toISOString().slice(0, 10)}. Submit a continuing review.`, `/irb/applications/${app.id}`);
    reminded++;
  }
  const overdue = await prisma.ethicsReviewApplication.findMany({
    where: { status: { in: ["APPROVED", "APPROVED_WITH_CONDITIONS"] }, approvalValidUntil: { lt: new Date() } },
    take: 500,
  }).catch(() => []);
  let expired = 0;
  for (const app of overdue) {
    const hasContinuing = await prisma.ethicsContinuingReview.findFirst({ where: { applicationId: app.id, submittedAt: { not: null } } }).catch(() => null);
    if (hasContinuing) continue;
    await prisma.ethicsReviewApplication.update({ where: { id: app.id }, data: { status: "EXPIRED" } }).catch(() => undefined);
    await writeAudit({ actorId: null, action: "research.irb.expire", entityType: "EthicsReviewApplication", entityId: app.id, after: { protocolNumber: app.protocolNumber, detectedBy: "system" } }).catch(() => undefined);
    expired++;
  }
  return { expired, reminded };
}

/** Read-logged IRB application fetch (reviewers/applicant/chair). */
export async function getIrbApplicationForRead(applicationId: string) {
  const actor = await requireUser();
  const app = await prisma.ethicsReviewApplication.findUniqueOrThrow({
    where: { id: applicationId },
    include: { amendments: true, continuingReviewsList: true, adverseEventsList: true },
  });
  await logReadAccess({
    actorId: actor.id, actorRole: actor.role, action: "research.irb.view",
    entityType: "EthicsReviewApplication", entityId: app.id, entityOwnerId: app.submittedById, outcome: "ALLOWED",
  });
  return app;
}
