"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { ForbiddenError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { grantDisbursementSchema, grantReceiptThreshold, grantReportSchema, grantUtilizationSchema, researchGrantCreateSchema } from "@/lib/research/schemas";
import { RESEARCH_DIRECTOR_ROLES, coded, fail, type ActionResult } from "@/lib/research/shared";
import { notify } from "@/lib/notifications/send";
import { revalidateTag } from "next/cache";

function assertDirector(actor: { role: string }) {
  if (!(RESEARCH_DIRECTOR_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("RESEARCH_DIRECTOR or ADMIN required.");
}

async function facultyUserId(facultyId: string): Promise<string | null> {
  const f = await prisma.faculty.findUnique({ where: { id: facultyId }, select: { userId: true } }).catch(() => null);
  return f?.userId ?? null;
}

export async function createGrant(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = researchGrantCreateSchema.parse(input);
    const actor = await requireUser();
    assertDirector(actor);
    const row = await withAudit(
      { action: "research.grant.create", entityType: "ResearchGrant", roles: [...RESEARCH_DIRECTOR_ROLES] },
      async (tx) => {
        await tx.fundingAgency.findUniqueOrThrow({ where: { id: data.agencyId } });
        await tx.faculty.findUniqueOrThrow({ where: { id: data.leadFacultyId } });
        const created = await tx.researchGrant.create({
          data: {
            agencyId: data.agencyId, grantNumber: data.grantNumber, title: data.title,
            program: data.program ?? null, grantType: data.grantType,
            totalAmount: data.totalAmount, currency: data.currency,
            remainingAmount: data.totalAmount,
            startDate: data.startDate, endDate: data.endDate,
            leadCenterId: data.leadCenterId ?? null, leadFacultyId: data.leadFacultyId,
            projectId: data.projectId ?? null, contractBlobUrl: data.contractBlobUrl ?? null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateGrant(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = researchGrantCreateSchema.partial().parse(input);
    const actor = await requireUser();
    assertDirector(actor);
    const row = await withAudit(
      { action: "research.grant.update", entityType: "ResearchGrant", roles: [...RESEARCH_DIRECTOR_ROLES] },
      async (tx) => {
        const updated = await tx.researchGrant.update({
          where: { id },
          data: {
            ...(data.title !== undefined ? { title: data.title } : {}),
            ...(data.totalAmount !== undefined ? { totalAmount: data.totalAmount } : {}),
            ...(data.endDate !== undefined ? { endDate: data.endDate } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function submitGrant(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    assertDirector(actor);
    const row = await withAudit(
      { action: "research.grant.submit", entityType: "ResearchGrant", roles: [...RESEARCH_DIRECTOR_ROLES] },
      async (tx) => {
        const grant = await tx.researchGrant.findUniqueOrThrow({ where: { id } });
        if (grant.status !== "PROPOSAL") throw coded("INVALID_STATUS", 409, `Grant is ${grant.status}; only PROPOSAL can be submitted.`);
        const updated = await tx.researchGrant.update({ where: { id }, data: { status: "SUBMITTED" }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function approveGrant(id: string, input: { contractBlobUrl?: string; signedContractAt?: string | Date }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ contractBlobUrl: z.string().optional(), signedContractAt: z.coerce.date().optional() }).parse(input);
    const actor = await requireUser();
    assertDirector(actor);
    const row = await withAudit(
      { action: "research.grant.approve", entityType: "ResearchGrant", roles: [...RESEARCH_DIRECTOR_ROLES] },
      async (tx) => {
        const grant = await tx.researchGrant.findUniqueOrThrow({ where: { id } });
        if (!["PROPOSAL", "SUBMITTED"].includes(grant.status)) throw coded("INVALID_STATUS", 409, `Grant is ${grant.status}.`);
        const updated = await tx.researchGrant.update({
          where: { id },
          data: { status: "APPROVED", contractBlobUrl: parsed.contractBlobUrl ?? grant.contractBlobUrl, signedContractAt: parsed.signedContractAt ?? null },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    const grant = await prisma.researchGrant.findUnique({ where: { id }, select: { leadFacultyId: true, title: true } }).catch(() => null);
    if (grant) {
      const uid = await facultyUserId(grant.leadFacultyId);
      if (uid) await notify({ recipientId: uid, type: "research.grant.approved", title: "Research grant approved", body: grant.title, linkUrl: `/research/grants/${id}` }).catch(() => undefined);
    }
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function activateGrant(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    assertDirector(actor);
    const row = await withAudit(
      { action: "research.grant.activate", entityType: "ResearchGrant", roles: [...RESEARCH_DIRECTOR_ROLES] },
      async (tx) => {
        const grant = await tx.researchGrant.findUniqueOrThrow({ where: { id } });
        if (grant.status !== "APPROVED") throw coded("INVALID_STATUS", 409, `Grant is ${grant.status}; only APPROVED can activate.`);
        const updated = await tx.researchGrant.update({ where: { id }, data: { status: "ACTIVE" }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function extendGrant(id: string, input: { extensionUntil: string | Date; reason: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ extensionUntil: z.coerce.date(), reason: z.string().trim().min(5) }).parse(input);
    const actor = await requireUser();
    assertDirector(actor);
    const row = await withAudit(
      { action: "research.grant.extend", entityType: "ResearchGrant", roles: [...RESEARCH_DIRECTOR_ROLES], contextJson: { reason: parsed.reason } },
      async (tx) => {
        const updated = await tx.researchGrant.update({ where: { id }, data: { extensionUntil: parsed.extensionUntil, status: "EXTENDED" }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function completeGrant(id: string, input: { finalReportBlobUrl?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    assertDirector(actor);
    const row = await withAudit(
      { action: "research.grant.complete", entityType: "ResearchGrant", roles: [...RESEARCH_DIRECTOR_ROLES] },
      async (tx) => {
        const updated = await tx.researchGrant.update({ where: { id }, data: { status: "COMPLETED" }, select: { id: true } });
        void input;
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function terminateGrant(id: string, input: { reason: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(5) }).parse(input);
    const row = await withAudit(
      { action: "research.grant.terminate", entityType: "ResearchGrant", roles: ["ADMIN"], contextJson: { reason: parsed.reason } },
      async (tx) => {
        const updated = await tx.researchGrant.update({ where: { id }, data: { status: "TERMINATED", remarks: parsed.reason }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordDisbursement(grantId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = grantDisbursementSchema.parse(input);
    const actor = await requireUser();
    assertDirector(actor);
    const row = await withAudit(
      { action: "research.grant.disbursement.record", entityType: "GrantDisbursement", roles: [...RESEARCH_DIRECTOR_ROLES] },
      async (tx) => {
        const grant = await tx.researchGrant.findUniqueOrThrow({ where: { id: grantId } });
        const alreadyReleased = Number(grant.releasedAmount);
        if (alreadyReleased + data.amount > Number(grant.totalAmount)) {
          throw coded("DISBURSEMENT_EXCEEDS_TOTAL", 422, "Cumulative disbursements would exceed totalAmount.");
        }
        const created = await tx.grantDisbursement.create({
          data: {
            grantId, tranche: data.tranche, amount: data.amount, receivedAt: data.receivedAt,
            referenceNumber: data.referenceNumber ?? null, bankAccount: data.bankAccount ?? null,
            notes: data.notes ?? null, recordedById: actor.id,
          },
          select: { id: true },
        });
        const newReleased = alreadyReleased + data.amount;
        await tx.researchGrant.update({
          where: { id: grantId },
          data: { releasedAmount: newReleased, remainingAmount: Number(grant.totalAmount) - Number(grant.utilizedAmount) },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("grant-portfolio", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordUtilization(grantId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = grantUtilizationSchema.parse(input);
    const actor = await requireUser();
    const grant = await prisma.researchGrant.findUniqueOrThrow({ where: { id: grantId } });
    const leadUserId = await facultyUserId(grant.leadFacultyId);
    const isLead = leadUserId === actor.id;
    if (!isLead && !(RESEARCH_DIRECTOR_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("Only the lead faculty or RESEARCH_DIRECTOR may record utilizations.");
    if (data.amount > Number(grant.remainingAmount)) {
      return { ok: false, error: { code: "INSUFFICIENT_FUNDS", status: 422, message: `Utilization exceeds remaining grant balance (${grant.remainingAmount}).` } };
    }
    if (data.amount > grantReceiptThreshold() && !data.receiptBlobUrl) {
      return { ok: false, error: { code: "RECEIPT_REQUIRED", status: 422, message: `A receipt is required for amounts above PHP ${grantReceiptThreshold()}.` } };
    }
    const row = await withAudit(
      { action: "research.grant.utilization.record", entityType: "GrantUtilization", roles: ["RESEARCH_DIRECTOR", "ADMIN", "FACULTY"] },
      async (tx) => {
        const created = await tx.grantUtilization.create({
          data: {
            grantId, category: data.category, amount: data.amount, description: data.description,
            incurredAt: data.incurredAt, receiptBlobUrl: data.receiptBlobUrl ?? null,
            orNumber: data.orNumber ?? null, dvNumber: data.dvNumber ?? null, recordedById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function approveUtilization(utilizationId: string, input: { approved: boolean; rejectionReason?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ approved: z.boolean(), rejectionReason: z.string().trim().optional() }).parse(input);
    const actor = await requireUser();
    assertDirector(actor);
    const row = await withAudit(
      { action: "research.grant.utilization.approve", entityType: "GrantUtilization", roles: [...RESEARCH_DIRECTOR_ROLES] },
      async (tx) => {
        const util = await tx.grantUtilization.findUniqueOrThrow({ where: { id: utilizationId } });
        if (util.status !== "SUBMITTED" && util.status !== "UNDER_REVIEW") throw coded("INVALID_STATUS", 409, `Utilization is ${util.status}.`);
        if (parsed.approved && Number(util.amount) > grantReceiptThreshold() && !util.receiptBlobUrl) {
          throw coded("RECEIPT_REQUIRED", 422, "Utilization above the receipt threshold cannot be approved without a receipt.");
        }
        const updated = await tx.grantUtilization.update({
          where: { id: utilizationId },
          data: {
            status: parsed.approved ? "APPROVED" : "REJECTED",
            approvedById: parsed.approved ? actor.id : null,
            approvedAt: parsed.approved ? new Date() : null,
            rejectionReason: parsed.approved ? null : (parsed.rejectionReason ?? "Rejected without reason"),
          },
          select: { id: true, grantId: true, amount: true },
        });
        if (parsed.approved) {
          const grant = await tx.researchGrant.findUniqueOrThrow({ where: { id: updated.grantId } });
          const utilized = Number(grant.utilizedAmount) + Number(updated.amount);
          await tx.researchGrant.update({
            where: { id: updated.grantId },
            data: { utilizedAmount: utilized, remainingAmount: Number(grant.totalAmount) - utilized },
          });
        }
        return { entityId: utilizationId, value: { id: updated.id } };
      },
    );
    const util = await prisma.grantUtilization.findUnique({ where: { id: utilizationId }, select: { grantId: true } }).catch(() => null);
    if (parsed.approved && util) {
      const grant = await prisma.researchGrant.findUnique({ where: { id: util.grantId }, select: { leadFacultyId: true } }).catch(() => null);
      const uid = grant ? await facultyUserId(grant.leadFacultyId) : null;
      if (uid) await notify({ recipientId: uid, type: "research.grant.utilization.approved", title: "Grant utilization approved", body: "A utilization was approved against your grant.", linkUrl: `/research/grants/${util.grantId}` }).catch(() => undefined);
    }
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function submitGrantReport(grantId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = grantReportSchema.parse(input);
    const actor = await requireUser();
    const grant = await prisma.researchGrant.findUniqueOrThrow({ where: { id: grantId } });
    const leadUserId = await facultyUserId(grant.leadFacultyId);
    if (leadUserId !== actor.id && !(RESEARCH_DIRECTOR_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("Only the lead faculty or RESEARCH_DIRECTOR may submit grant reports.");
    const row = await withAudit(
      { action: "research.grant.report.submit", entityType: "GrantReport", roles: ["RESEARCH_DIRECTOR", "ADMIN", "FACULTY"] },
      async (tx) => {
        const created = await tx.grantReport.create({
          data: {
            grantId, reportType: data.reportType, periodStart: data.periodStart, periodEnd: data.periodEnd,
            dueDate: data.dueDate, submittedAt: new Date(), submittedById: actor.id,
            reportBlobUrl: data.reportBlobUrl ?? null, status: "SUBMITTED",
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function reviewGrantReport(reportId: string, input: { status: string; reviewerNotes?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ status: z.enum(["ACCEPTED", "REVISION_REQUIRED", "REJECTED"]), reviewerNotes: z.string().trim().optional() }).parse(input);
    const actor = await requireUser();
    assertDirector(actor);
    const row = await withAudit(
      { action: "research.grant.report.review", entityType: "GrantReport", roles: [...RESEARCH_DIRECTOR_ROLES] },
      async (tx) => {
        const updated = await tx.grantReport.update({
          where: { id: reportId },
          data: { status: parsed.status, reviewedById: actor.id, reviewedAt: new Date(), reviewerNotes: parsed.reviewerNotes ?? null },
          select: { id: true },
        });
        return { entityId: reportId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/** Daily reminder sweep (cron): reports due within GRANT_REPORT_REMINDER_DAYS, grants ending within GRANT_END_REMINDER_DAYS. */
export async function runGrantReminderSweep(): Promise<{ notified: number }> {
  const reportDays = Number(process.env.GRANT_REPORT_REMINDER_DAYS ?? 30) || 30;
  const endDays = Number(process.env.GRANT_END_REMINDER_DAYS ?? 60) || 60;
  let notified = 0;
  const reports = await prisma.grantReport.findMany({
    where: { status: "PENDING", dueDate: { lte: new Date(Date.now() + reportDays * 86400000) } },
    include: { grant: { select: { leadFacultyId: true, title: true } } },
    take: 500,
  }).catch(() => []);
  for (const r of reports) {
    const uid = await facultyUserId(r.grant.leadFacultyId);
    if (uid) {
      await notify({ recipientId: uid, type: "research.grant.report.due", title: "Grant report due soon", body: `${r.reportType} report for ${r.grant.title} is due ${r.dueDate.toISOString().slice(0, 10)}.`, linkUrl: "/research/grants" }).catch(() => undefined);
      notified++;
    }
  }
  const ending = await prisma.researchGrant.findMany({
    where: { status: { in: ["ACTIVE", "APPROVED", "EXTENDED"] }, endDate: { lte: new Date(Date.now() + endDays * 86400000) } },
    take: 500,
  }).catch(() => []);
  for (const g of ending) {
    const uid = await facultyUserId(g.leadFacultyId);
    if (uid) {
      await notify({ recipientId: uid, type: "research.grant.end.soon", title: "Grant ending soon", body: `${g.title} ends ${g.endDate.toISOString().slice(0, 10)}.`, linkUrl: "/research/grants" }).catch(() => undefined);
      notified++;
    }
  }
  await writeAudit({ actorId: null, action: "research.grant.report.review", entityType: "GrantReport", entityId: null, after: { sweep: true, notified, actorKind: "SYSTEM" } }).catch(() => undefined);
  return { notified };
}

