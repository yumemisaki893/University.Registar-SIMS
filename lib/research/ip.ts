"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { ForbiddenError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { ipDisclosureSchema, ipSharePolicy } from "@/lib/research/schemas";
import { coded, fail, type ActionResult } from "@/lib/research/shared";
import { nextSequence, pad5 } from "@/lib/continuing/shared";
import { notify } from "@/lib/notifications/send";
import { logReadAccess } from "@/lib/governance/read-log";
import { revalidateTag } from "next/cache";

const TTO_ROLES = ["TECHNOLOGY_TRANSFER_OFFICER", "ADMIN"] as const;

function assertTTO(actor: { role: string }) {
  if (!(TTO_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("TECHNOLOGY_TRANSFER_OFFICER or ADMIN required.");
}

export async function createIPDisclosure(input: unknown): Promise<ActionResult<{ id: string; disclosureNumber: string }>> {
  try {
    const data = ipDisclosureSchema.parse(input);
    const actor = await requireUser();
    const year = new Date().getFullYear();
    const row = await withAudit(
      { action: "research.ip.disclosure.create", entityType: "IPDisclosure", roles: ["TECHNOLOGY_TRANSFER_OFFICER", "ADMIN", "FACULTY", "STUDENT"] },
      async (tx) => {
        const seq = await nextSequence(tx, `ip-disclosure-${year}`);
        const disclosureNumber = `UA-IP-${year}-${pad5(seq)}`;
        const created = await tx.iPDisclosure.create({
          data: {
            disclosureNumber, title: data.title, description: data.description, ipType: data.ipType,
            inventorsJson: data.inventorsJson as never, projectId: data.projectId ?? null,
            disclosureBlobUrl: data.disclosureBlobUrl, submittedById: actor.id, status: "DRAFT",
          },
          select: { id: true, disclosureNumber: true },
        });
        if (data.projectId) await tx.researchProject.update({ where: { id: data.projectId }, data: { ipDisclosures: { increment: 1 } } }).catch(() => undefined);
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function submitIPDisclosure(disclosureId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const disclosure = await prisma.iPDisclosure.findUniqueOrThrow({ where: { id: disclosureId } });
    if (disclosure.submittedById !== actor.id && !(TTO_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("Only the discloser or TTO may submit.");
    const row = await withAudit(
      { action: "research.ip.disclosure.submit", entityType: "IPDisclosure", roles: ["TECHNOLOGY_TRANSFER_OFFICER", "ADMIN", "FACULTY", "STUDENT"] },
      async (tx) => {
        const updated = await tx.iPDisclosure.update({ where: { id: disclosureId }, data: { status: "SUBMITTED" }, select: { id: true } });
        return { entityId: disclosureId, value: updated };
      },
    );
    const ttos = await prisma.user.findMany({ where: { role: { in: ["TECHNOLOGY_TRANSFER_OFFICER", "ADMIN"] } }, select: { id: true } }).catch(() => []);
    for (const t of ttos) await notify({ recipientId: t.id, type: "research.ip.disclosure.submitted", title: "IP disclosure submitted", body: disclosure.title, linkUrl: `/research/ip/disclosures/${disclosureId}` }).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function assignTTCReviewer(disclosureId: string, reviewerId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    assertTTO(actor);
    const row = await withAudit(
      { action: "research.ip.disclosure.assign", entityType: "IPDisclosure", roles: [...TTO_ROLES] },
      async (tx) => {
        const updated = await tx.iPDisclosure.update({
          where: { id: disclosureId },
          data: { ttcReviewerId: reviewerId, status: "UNDER_TTC_REVIEW" },
          select: { id: true },
        });
        return { entityId: disclosureId, value: updated };
      },
    );
    await notify({ recipientId: reviewerId, type: "research.ip.ttc.reviewed", title: "TTC review assigned", body: "You were assigned to review an IP disclosure.", linkUrl: `/research/ip/disclosures/${disclosureId}` }).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordTTCReview(disclosureId: string, input: { ttcNotes?: string; priorArtSearchJson?: unknown; commercialPotential?: string; protectionStrategy?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({
      ttcNotes: z.string().trim().optional(),
      priorArtSearchJson: z.record(z.string(), z.unknown()).optional(),
      commercialPotential: z.enum(["UNKNOWN", "LOW", "MEDIUM", "HIGH", "VERY_HIGH"]).optional(),
      protectionStrategy: z.enum(["UNDECIDED", "FILE_PATENT", "FILE_UTILITY_MODEL", "FILE_INDUSTRIAL_DESIGN", "FILE_TRADEMARK", "COPYRIGHT_REGISTRATION", "TRADE_SECRET", "PUBLISH_AS_PRIOR_ART", "OPEN_SOURCE", "RELEASE_TO_INVENTORS"]).optional(),
    }).parse(input);
    const actor = await requireUser();
    assertTTO(actor);
    const row = await withAudit(
      { action: "research.ip.disclosure.review", entityType: "IPDisclosure", roles: [...TTO_ROLES] },
      async (tx) => {
        const updated = await tx.iPDisclosure.update({
          where: { id: disclosureId },
          data: {
            ttcNotes: parsed.ttcNotes ?? null,
            priorArtSearchJson: (parsed.priorArtSearchJson ?? null) as never,
            commercialPotential: parsed.commercialPotential as never,
            protectionStrategy: parsed.protectionStrategy as never,
            ttcReviewerId: actor.id, ttcReviewedAt: new Date(),
          },
          select: { id: true, submittedById: true },
        });
        return { entityId: disclosureId, value: updated };
      },
    );
    const d = await prisma.iPDisclosure.findUnique({ where: { id: disclosureId }, select: { submittedById: true } }).catch(() => null);
    if (d) await notify({ recipientId: d.submittedById, type: "research.ip.ttc.reviewed", title: "TTC review recorded", body: "Your IP disclosure review is available.", linkUrl: `/research/ip/disclosures/${disclosureId}` }).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function decideDisclosure(disclosureId: string, input: { status: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ status: z.enum(["APPROVED_FOR_PROTECTION", "APPROVED_FOR_PUBLICATION", "REJECTED", "RELEASED_TO_INVENTORS", "RETURNED_FOR_INFO"]) }).parse(input);
    const actor = await requireUser();
    assertTTO(actor);
    const row = await withAudit(
      { action: "research.ip.disclosure.decide", entityType: "IPDisclosure", roles: [...TTO_ROLES] },
      async (tx) => {
        const updated = await tx.iPDisclosure.update({ where: { id: disclosureId }, data: { status: parsed.status }, select: { id: true } });
        return { entityId: disclosureId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function createIPApplication(disclosureId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = z.object({
      applicationType: z.enum(["INVENTION_PATENT", "UTILITY_MODEL", "INDUSTRIAL_DESIGN", "TRADEMARK", "COPYRIGHT", "PLANT_VARIETY", "TRADE_SECRET", "PCT_APPLICATION", "OTHER"]),
      jurisdiction: z.string().trim().default("PH"),
      attorneyFirm: z.string().trim().optional(),
      attorneyReference: z.string().trim().optional(),
    }).parse(input);
    const actor = await requireUser();
    assertTTO(actor);
    const row = await withAudit(
      { action: "research.ip.application.create", entityType: "IPApplication", roles: [...TTO_ROLES] },
      async (tx) => {
        const created = await tx.iPApplication.create({
          data: {
            disclosureId, applicationType: data.applicationType, jurisdiction: data.jurisdiction,
            attorneyFirm: data.attorneyFirm ?? null, attorneyReference: data.attorneyReference ?? null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

async function updateApplication(applicationId: string, action: "research.ip.application.file" | "research.ip.application.grant" | "research.ip.application.renew" | "research.ip.application.update", data: Record<string, unknown>) {
  return withAudit(
    { action, entityType: "IPApplication", roles: [...TTO_ROLES] },
    async (tx) => {
      const updated = await tx.iPApplication.update({ where: { id: applicationId }, data: data as never, select: { id: true } });
      return { entityId: applicationId, value: updated };
    },
  );
}

export async function recordFiling(applicationId: string, input: { applicationNumber: string; filingDate: string | Date; jurisdiction?: string; attorneyFirm?: string; attorneyReference?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({
      applicationNumber: z.string().trim().min(1), filingDate: z.coerce.date(),
      jurisdiction: z.string().trim().optional(), attorneyFirm: z.string().trim().optional(), attorneyReference: z.string().trim().optional(),
    }).parse(input);
    const actor = await requireUser();
    assertTTO(actor);
    const row = await updateApplication(applicationId, "research.ip.application.file", {
      applicationNumber: parsed.applicationNumber, filingDate: parsed.filingDate, status: "FILED",
      ...(parsed.jurisdiction ? { jurisdiction: parsed.jurisdiction } : {}),
      ...(parsed.attorneyFirm ? { attorneyFirm: parsed.attorneyFirm } : {}),
      ...(parsed.attorneyReference ? { attorneyReference: parsed.attorneyReference } : {}),
    });
    const app = await prisma.iPApplication.findUnique({ where: { id: applicationId }, select: { disclosure: { select: { submittedById: true } } } }).catch(() => null);
    if (app) await notify({ recipientId: app.disclosure.submittedById, type: "research.ip.application.filed", title: "IP application filed", body: `Application ${parsed.applicationNumber} filed.`, linkUrl: "/my-ip" }).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordGrant(applicationId: string, input: { grantDate: string | Date; grantNumber: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ grantDate: z.coerce.date(), grantNumber: z.string().trim().min(1) }).parse(input);
    const actor = await requireUser();
    assertTTO(actor);
    const row = await updateApplication(applicationId, "research.ip.application.grant", { grantDate: parsed.grantDate, grantNumber: parsed.grantNumber, status: "GRANTED" });
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordRenewal(applicationId: string, input: { renewalDueAt?: string | Date; nextActionDueAt?: string | Date; nextActionDescription?: string; costToDate?: number }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({
      renewalDueAt: z.coerce.date().optional(), nextActionDueAt: z.coerce.date().optional(),
      nextActionDescription: z.string().trim().optional(), costToDate: z.coerce.number().min(0).optional(),
      statusRenewed: z.boolean().optional(),
    }).parse(input);
    const actor = await requireUser();
    assertTTO(actor);
    const row = await updateApplication(applicationId, "research.ip.application.renew", {
      ...(parsed.renewalDueAt ? { renewalDueAt: parsed.renewalDueAt } : {}),
      ...(parsed.nextActionDueAt ? { nextActionDueAt: parsed.nextActionDueAt } : {}),
      ...(parsed.nextActionDescription ? { nextActionDescription: parsed.nextActionDescription } : {}),
      ...(parsed.costToDate !== undefined ? { costToDate: parsed.costToDate } : {}),
      ...(parsed.statusRenewed ? { status: "RENEWED" } : {}),
    });
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function abandonApplication(applicationId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(5) }).parse({ reason });
    const actor = await requireUser();
    assertTTO(actor);
    const row = await withAudit(
      { action: "research.ip.application.abandon", entityType: "IPApplication", roles: [...TTO_ROLES], contextJson: { reason: parsed.reason } },
      async (tx) => {
        const updated = await tx.iPApplication.update({ where: { id: applicationId }, data: { status: "ABANDONED" }, select: { id: true } });
        return { entityId: applicationId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function createCommercialization(applicationId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = z.object({
      licenseType: z.enum(["EXCLUSIVE", "NON_EXCLUSIVE", "SOLE", "CO_OWNERSHIP", "ASSIGNMENT", "OPTION", "SPIN_OFF", "OTHER"]),
      licenseeName: z.string().trim().min(1),
      licenseeOrg: z.string().trim().optional(),
      agreementDate: z.coerce.date(),
      effectiveFrom: z.coerce.date(),
      effectiveUntil: z.coerce.date().optional(),
      territory: z.string().trim().default("Philippines"),
      royaltyRate: z.coerce.number().min(0).max(100).optional(),
      upfrontFee: z.coerce.number().min(0).optional(),
      milestoneJson: z.array(z.object({ milestone: z.string(), amount: z.coerce.number().min(0), achieved: z.boolean().optional() })).optional(),
      institutionSharePercent: z.coerce.number().min(0).max(100).optional(),
      inventorsSharePercent: z.coerce.number().min(0).max(100).optional(),
      agreementBlobUrl: z.string().optional(),
    }).parse(input);
    const actor = await requireUser();
    assertTTO(actor);
    const policy = ipSharePolicy();
    const institutionShare = data.institutionSharePercent ?? policy.institution;
    const inventorsShare = data.inventorsSharePercent ?? policy.inventors;
    if (Math.abs(institutionShare + inventorsShare - 100) > 0.01) {
      return { ok: false, error: { code: "SHARE_SUM_INVALID", status: 422, message: `Institution + inventor shares must sum to 100 (RA 9500); got ${institutionShare + inventorsShare}.` } };
    }
    const row = await withAudit(
      { action: "research.ip.commercialization.create", entityType: "IPCommercialization", roles: [...TTO_ROLES] },
      async (tx) => {
        const created = await tx.iPCommercialization.create({
          data: {
            applicationId, licenseType: data.licenseType, licenseeName: data.licenseeName, licenseeOrg: data.licenseeOrg ?? null,
            agreementDate: data.agreementDate, effectiveFrom: data.effectiveFrom, effectiveUntil: data.effectiveUntil ?? null,
            territory: data.territory, royaltyRate: data.royaltyRate ?? null, upfrontFee: data.upfrontFee ?? null,
            milestoneJson: (data.milestoneJson ?? null) as never,
            institutionSharePercent: institutionShare, inventorsSharePercent: inventorsShare,
            agreementBlobUrl: data.agreementBlobUrl ?? null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordRevenue(commercializationId: string, input: { amount: number; currency?: string; source: string; receivedAt: string | Date }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({
      amount: z.coerce.number().positive(), currency: z.string().trim().optional(),
      source: z.string().trim().min(1), receivedAt: z.coerce.date(),
    }).parse(input);
    const actor = await requireUser();
    assertTTO(actor);
    const row = await withAudit(
      { action: "research.ip.commercialization.revenue", entityType: "IPCommercialization", roles: [...TTO_ROLES], contextJson: { source: parsed.source, currency: parsed.currency ?? "PHP" } },
      async (tx) => {
        const comm = await tx.iPCommercialization.findUniqueOrThrow({ where: { id: commercializationId } });
        const total = Number(comm.totalRevenueToDate) + parsed.amount;
        const institutionShare = Math.round(total * (Number(comm.institutionSharePercent) / 100) * 100) / 100;
        const updated = await tx.iPCommercialization.update({
          where: { id: commercializationId },
          data: {
            totalRevenueToDate: total,
            institutionShareAmount: institutionShare,
            inventorsShareAmount: Math.round((total - institutionShare) * 100) / 100,
            status: "ACTIVE",
          },
          select: { id: true },
        });
        return { entityId: commercializationId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function distributeShares(commercializationId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "research.ip.commercialization.distribute", entityType: "IPCommercialization", roles: ["ADMIN"] },
      async (tx) => {
        const updated = await tx.iPCommercialization.update({
          where: { id: commercializationId },
          data: { sharesDistributed: true, status: "COMPLETED" },
          select: { id: true, inventorsShareAmount: true, application: { select: { disclosure: { select: { submittedById: true } } } } },
        });
        // Pending disbursement record: a Payment row marked PUBLICATION_INCENTIVE is for incentives;
        // inventor shares are recorded as a zero-amount marker Payment via facultyId when inventors are faculty.
        const inventors = (await tx.iPDisclosure.findUnique({ where: { id: (await tx.iPApplication.findUnique({ where: { id: (await tx.iPCommercialization.findUnique({ where: { id: commercializationId }, select: { applicationId: true } }))?.applicationId ?? "" }, select: { disclosureId: true } }))?.disclosureId ?? "" }, select: { inventorsJson: true } }).catch(() => null))?.inventorsJson as Array<{ facultyId?: string }> | undefined;
        if (inventors?.length) {
          for (const inv of inventors) {
            if (!inv.facultyId) continue;
            await tx.payment.create({
              data: {
                facultyId: inv.facultyId,
                amount: Math.round((Number(updated.inventorsShareAmount) / inventors.length) * 100) / 100,
                method: "PUBLICATION_INCENTIVE",
                referenceNumber: `IP-SHARE-${commercializationId.slice(-6)}-${inv.facultyId.slice(-4)}`,
                recordedById: (await tx.user.findFirst({ where: { role: "ADMIN" }, select: { id: true } }))?.id ?? "system",
                notes: "IP commercialization inventor share distribution (RA 9500)",
              },
            }).catch(() => undefined);
          }
        }
        return { entityId: commercializationId, value: { id: updated.id } };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function terminateCommercialization(commercializationId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(5) }).parse({ reason });
    const row = await withAudit(
      { action: "research.ip.commercialization.terminate", entityType: "IPCommercialization", roles: ["ADMIN"], contextJson: { reason: parsed.reason } },
      async (tx) => {
        const updated = await tx.iPCommercialization.update({ where: { id: commercializationId }, data: { status: "TERMINATED" }, select: { id: true } });
        return { entityId: commercializationId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/** Daily IP reminder sweep (renewalDueAt / nextActionDueAt within IP_RENEWAL_REMINDER_DAYS=90). */
export async function runIpReminderSweep(): Promise<{ notified: number }> {
  const days = Number(process.env.IP_RENEWAL_REMINDER_DAYS ?? 90) || 90;
  const horizon = new Date(Date.now() + days * 86400000);
  const apps = await prisma.iPApplication.findMany({
    where: { status: { notIn: ["GRANTED", "ABANDONED", "LAPSED", "REJECTED"] }, OR: [{ renewalDueAt: { lte: horizon, gte: new Date() } }, { nextActionDueAt: { lte: horizon, gte: new Date() } }] },
    include: { disclosure: { select: { submittedById: true, title: true } } },
    take: 500,
  }).catch(() => []);
  let notified = 0;
  const ttos = await prisma.user.findMany({ where: { role: { in: ["TECHNOLOGY_TRANSFER_OFFICER", "ADMIN"] } }, select: { id: true } }).catch(() => []);
  for (const a of apps) {
    for (const t of ttos) {
      await notify({ recipientId: t.id, type: "research.ip.renewal.due", title: "IP renewal/action due soon", body: `${a.disclosure.title} — action due ${(a.nextActionDueAt ?? a.renewalDueAt)?.toISOString().slice(0, 10)}.`, linkUrl: "/research/ip/applications" }).catch(() => undefined);
      notified++;
    }
  }
  return { notified };
}

export async function getIPDisclosureForRead(disclosureId: string) {
  const actor = await requireUser();
  const d = await prisma.iPDisclosure.findUniqueOrThrow({
    where: { id: disclosureId },
    include: { applications: { include: { commercializations: true } } },
  });
  await logReadAccess({
    actorId: actor.id, actorRole: actor.role, action: "research.ip.view",
    entityType: "IPDisclosure", entityId: d.id, entityOwnerId: d.submittedById, outcome: "ALLOWED",
  });
  return d;
}
