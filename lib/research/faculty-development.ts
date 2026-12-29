"use server";

import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { ForbiddenError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { facultyDevGrantSchema, publicationIncentiveSchema } from "@/lib/research/schemas";
import { coded, fail, type ActionResult } from "@/lib/research/shared";
import { notify } from "@/lib/notifications/send";
import { revalidateTag } from "next/cache";

async function myFacultyId(userId: string): Promise<string | null> {
  const f = await prisma.faculty.findFirst({ where: { userId }, select: { id: true } }).catch(() => null);
  return f?.id ?? null;
}

export async function submitDevelopmentGrant(facultyId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = facultyDevGrantSchema.parse(input);
    const actor = await requireUser();
    const isDirector = ["RESEARCH_DIRECTOR", "ADMIN"].includes(actor.role);
    const isSelf = (await myFacultyId(actor.id)) === facultyId;
    // A faculty member submitting for another faculty's scholarship requires the director path;
    // otherwise the applicant is the faculty member themself (facultyId must match their record).
    if (!isSelf && !isDirector) throw new ForbiddenError("Faculty may submit only their own development grants (or via RESEARCH_DIRECTOR).");
    const row = await withAudit(
      { action: "facultydev.grant.submit", entityType: "FacultyDevelopmentGrant", roles: ["RESEARCH_DIRECTOR", "ADMIN", "FACULTY"] },
      async (tx) => {
        await tx.faculty.findUniqueOrThrow({ where: { id: facultyId } });
        const created = await tx.facultyDevelopmentGrant.create({
          data: {
            facultyId, grantType: data.grantType, title: data.title, description: data.description ?? null,
            fundingAgency: data.fundingAgency ?? null, amount: data.amount ?? null, currency: data.currency,
            startDate: data.startDate, endDate: data.endDate, applicationBlobUrl: data.applicationBlobUrl,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function approveDevelopmentGrant(grantId: string, input: { approvalBlobUrl?: string; obligationsJson?: unknown }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ approvalBlobUrl: z.string().optional(), obligationsJson: z.unknown().optional() }).parse(input);
    const actor = await requireUser();
    if (!["RESEARCH_DIRECTOR", "ADMIN"].includes(actor.role)) throw new ForbiddenError("RESEARCH_DIRECTOR or ADMIN required.");
    const row = await withAudit(
      { action: "facultydev.grant.approve", entityType: "FacultyDevelopmentGrant", roles: ["RESEARCH_DIRECTOR", "ADMIN"] },
      async (tx) => {
        const updated = await tx.facultyDevelopmentGrant.update({
          where: { id: grantId },
          data: { status: "APPROVED", approvalBlobUrl: parsed.approvalBlobUrl ?? null, obligationsJson: (parsed.obligationsJson ?? null) as never },
          select: { id: true, facultyId: true },
        });
        return { entityId: grantId, value: updated };
      },
    );
    const grant = await prisma.facultyDevelopmentGrant.findUnique({ where: { id: grantId }, select: { faculty: { select: { userId: true } }, title: true } }).catch(() => null);
    if (grant?.faculty.userId) await notify({ recipientId: grant.faculty.userId, type: "facultydev.grant.approved", title: "Development grant approved", body: grant.title, linkUrl: "/my-faculty-development" }).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordDevelopmentGrantProgress(grantId: string, input: { progressReportsJson: unknown }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ progressReportsJson: z.unknown() }).parse(input);
    const actor = await requireUser();
    const grant = await prisma.facultyDevelopmentGrant.findUniqueOrThrow({ where: { id: grantId } });
    const isSelf = (await myFacultyId(actor.id)) === grant.facultyId;
    if (!isSelf && !["RESEARCH_DIRECTOR", "ADMIN"].includes(actor.role)) throw new ForbiddenError("Only the grantee or RESEARCH_DIRECTOR may record progress.");
    const row = await withAudit(
      { action: "facultydev.grant.progress", entityType: "FacultyDevelopmentGrant", roles: ["RESEARCH_DIRECTOR", "ADMIN", "FACULTY"] },
      async (tx) => {
        const existing = (grant.progressReportsJson as unknown[] | null) ?? [];
        const updated = await tx.facultyDevelopmentGrant.update({
          where: { id: grantId },
          data: { progressReportsJson: [...existing, parsed.progressReportsJson] as never, status: grant.status === "APPROVED" ? "ACTIVE" : grant.status },
          select: { id: true },
        });
        return { entityId: grantId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function completeDevelopmentGrant(grantId: string, input: { finalReportBlobUrl: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ finalReportBlobUrl: z.string().trim().min(1) }).parse(input);
    const actor = await requireUser();
    if (!["RESEARCH_DIRECTOR", "ADMIN"].includes(actor.role)) throw new ForbiddenError("RESEARCH_DIRECTOR or ADMIN required.");
    const row = await withAudit(
      { action: "facultydev.grant.complete", entityType: "FacultyDevelopmentGrant", roles: ["RESEARCH_DIRECTOR", "ADMIN"] },
      async (tx) => {
        const updated = await tx.facultyDevelopmentGrant.update({
          where: { id: grantId },
          data: { status: "COMPLETED", finalReportBlobUrl: parsed.finalReportBlobUrl },
          select: { id: true, facultyId: true },
        });
        return { entityId: grantId, value: updated };
      },
    );
    const grant = await prisma.facultyDevelopmentGrant.findUnique({ where: { id: grantId }, include: { faculty: { select: { userId: true } } } }).catch(() => null);
    if (grant?.faculty.userId) await notify({ recipientId: grant.faculty.userId, type: "facultydev.grant.completed", title: "Development grant completed", body: "Your faculty development grant is marked completed.", linkUrl: "/my-faculty-development" }).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function terminateDevelopmentGrant(grantId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(5) }).parse({ reason });
    const row = await withAudit(
      { action: "facultydev.grant.terminate", entityType: "FacultyDevelopmentGrant", roles: ["ADMIN"], contextJson: { reason: parsed.reason } },
      async (tx) => {
        const updated = await tx.facultyDevelopmentGrant.update({ where: { id: grantId }, data: { status: "TERMINATED" }, select: { id: true } });
        return { entityId: grantId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

// ── Publication incentives ───────────────────────────────────────────────────
export async function submitPublicationIncentive(facultyId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = publicationIncentiveSchema.parse(input);
    const actor = await requireUser();
    const isSelf = (await myFacultyId(actor.id)) === facultyId;
    if (!isSelf && !["RESEARCH_DIRECTOR", "ADMIN"].includes(actor.role)) throw new ForbiddenError("Faculty may submit only their own publication incentives.");
    const row = await withAudit(
      { action: "research.incentive.submit", entityType: "PublicationIncentive", roles: ["RESEARCH_DIRECTOR", "ADMIN", "FACULTY"] },
      async (tx) => {
        const created = await tx.publicationIncentive.create({
          data: {
            facultyId, repositoryItemId: data.repositoryItemId ?? null,
            title: data.title, venue: data.venue, publicationDate: data.publicationDate,
            doi: data.doi ?? null, indexingBody: data.indexingBody ?? null, quartile: data.quartile ?? null,
            impactFactor: data.impactFactor ?? null,
            correspondingAuthor: data.correspondingAuthor, primaryAuthor: data.primaryAuthor,
            authorPosition: data.authorPosition ?? null, incentiveCategory: data.incentiveCategory,
            proofBlobUrl: data.proofBlobUrl ?? null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function reviewPublicationIncentive(incentiveId: string, input: { status: string; approvalNotes?: string; incentiveAmount?: number }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({
      status: z.enum(["APPROVED", "REJECTED", "UNDER_REVIEW"]),
      approvalNotes: z.string().trim().optional(),
      incentiveAmount: z.coerce.number().min(0).optional(),
    }).parse(input);
    const actor = await requireUser();
    if (!["RESEARCH_DIRECTOR", "ADMIN"].includes(actor.role)) throw new ForbiddenError("RESEARCH_DIRECTOR or ADMIN required.");
    const row = await withAudit(
      { action: "research.incentive.review", entityType: "PublicationIncentive", roles: ["RESEARCH_DIRECTOR", "ADMIN"] },
      async (tx) => {
        const updated = await tx.publicationIncentive.update({
          where: { id: incentiveId },
          data: {
            status: parsed.status,
            approvalNotes: parsed.approvalNotes ?? null,
            approvedById: parsed.status === "APPROVED" ? actor.id : null,
            approvedAt: parsed.status === "APPROVED" ? new Date() : null,
            ...(parsed.incentiveAmount !== undefined ? { incentiveAmount: parsed.incentiveAmount } : {}),
          },
          select: { id: true, facultyId: true },
        });
        return { entityId: incentiveId, value: updated };
      },
    );
    const inc = await prisma.publicationIncentive.findUnique({ where: { id: incentiveId }, include: { faculty: { select: { userId: true } } } }).catch(() => null);
    if (inc?.faculty.userId) {
      await notify({ recipientId: inc.faculty.userId, type: "research.incentive.approved", title: "Publication incentive reviewed", body: `Your incentive submission is ${parsed.status}.`, linkUrl: "/my-faculty-development" }).catch(() => undefined);
    }
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/**
 * Pay an approved incentive through Phase 8's financial model.
 * BREAKING Phase 8 change (flagged): Payment.facultyId added; faculty payments
 * relax the studentId-xor-owner invariant when facultyId is set.
 */
export async function markPublicationIncentivePaid(incentiveId: string, input: { paymentReference?: string }): Promise<ActionResult<{ id: string; paymentId: string }>> {
  try {
    const parsed = z.object({ paymentReference: z.string().trim().optional() }).parse(input);
    const actor = await requireUser();
    if (!["ADMIN", "FINANCE"].includes(actor.role)) throw new ForbiddenError("ADMIN or FINANCE required to pay incentives.");
    const result = await withAudit(
      { action: "research.incentive.paid", entityType: "PublicationIncentive", roles: ["ADMIN", "FINANCE"] },
      async (tx) => {
        const incentive = await tx.publicationIncentive.findUniqueOrThrow({ where: { id: incentiveId } });
        if (incentive.status !== "APPROVED") throw coded("NOT_APPROVED", 409, `Incentive is ${incentive.status}; only APPROVED can be paid.`);
        if (!incentive.incentiveAmount || Number(incentive.incentiveAmount) <= 0) throw coded("AMOUNT_MISSING", 422, "incentiveAmount must be set at review before payment.");
        const payment = await tx.payment.create({
          data: {
            facultyId: incentive.facultyId,
            amount: incentive.incentiveAmount,
            method: "PUBLICATION_INCENTIVE",
            referenceNumber: parsed.paymentReference ?? `INC-${randomBytes(4).toString("hex").toUpperCase()}`,
            recordedById: actor.id,
            notes: `Publication incentive: ${incentive.title} (${incentive.incentiveCategory})`,
          },
          select: { id: true },
        });
        const updated = await tx.publicationIncentive.update({
          where: { id: incentiveId },
          data: { status: "PAID", paidAt: new Date(), paymentReference: parsed.paymentReference ?? null },
          select: { id: true },
        });
        return { entityId: incentiveId, value: { id: updated.id, paymentId: payment.id } };
      },
    );
    const inc = await prisma.publicationIncentive.findUnique({ where: { id: incentiveId }, include: { faculty: { select: { userId: true } } } }).catch(() => null);
    if (inc?.faculty.userId) await notify({ recipientId: inc.faculty.userId, type: "research.incentive.paid", title: "Publication incentive paid", body: inc.title, linkUrl: "/my-faculty-development" }).catch(() => undefined);
    revalidateTag("publication-incentive-report", "max");
    return { ok: true, data: result };
  } catch (err) { return fail(err); }
}
