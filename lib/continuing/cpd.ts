"use server";

import { z } from "zod";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { cpdAccreditationSchema, cpdRecordSchema, externalProviderCreateSchema, prcReportSchema } from "@/lib/continuing/schemas";
import { CE_ADMIN_ROLES, PRC_ROLES, notifyCEStudent, type ActionResult } from "@/lib/continuing/shared";
import { storeFile } from "@/lib/admissions/storage";
import { notify } from "@/lib/notifications/send";
import { revalidateTag } from "next/cache";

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

// ---------- Accreditation ----------

export async function recordCPDAccreditation(programId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = cpdAccreditationSchema.parse(input);
    const row = await withAudit(
      { action: "ce.cpd.accredit", entityType: "CPDAccreditationRecord", roles: [...PRC_ROLES] },
      async (tx) => {
        await tx.continuingEducationProgram.findUniqueOrThrow({ where: { id: programId } });
        const created = await tx.cPDAccreditationRecord.create({
          data: {
            programId,
            prcAccreditationNumber: data.prcAccreditationNumber,
            prcAccreditedUnits: data.prcAccreditedUnits,
            accreditedDate: data.accreditedDate,
            expiresAt: data.expiresAt,
            prcProfession: data.prcProfession,
            competencyArea: data.competencyArea ?? null,
            accreditationBlobUrl: data.accreditationBlobUrl ?? null,
            status: "ACTIVE",
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("cpd-distribution", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function requestCPDAccreditationRenewal(accreditationId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "ce.cpd.renewal.request", entityType: "CPDAccreditationRecord", roles: [...PRC_ROLES] },
      async (tx) => {
        const updated = await tx.cPDAccreditationRecord.update({
          where: { id: accreditationId },
          data: { status: "RENEWAL_PENDING", renewalRequestedAt: new Date() },
          select: { id: true, programId: true },
        });
        return { entityId: accreditationId, value: { id: updated.id } };
      },
    );
    const admins = await prisma.user.findMany({ where: { role: { in: [...CE_ADMIN_ROLES] } }, select: { id: true } });
    for (const a of admins) {
      await notify({ recipientId: a.id, type: "ce.cpd.renewal.due", title: "CPD accreditation renewal requested", body: "A PRC CPD accreditation renewal was requested.", linkUrl: "/ce/programs" }).catch(() => undefined);
    }
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function markCPDAccreditationRenewed(accreditationId: string, input: { newExpiresAt: string | Date; newAccreditationBlobUrl?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ newExpiresAt: z.coerce.date(), newAccreditationBlobUrl: z.string().trim().optional() }).parse(input);
    const row = await withAudit(
      { action: "ce.cpd.renewal.mark", entityType: "CPDAccreditationRecord", roles: [...PRC_ROLES] },
      async (tx) => {
        const updated = await tx.cPDAccreditationRecord.update({
          where: { id: accreditationId },
          data: { status: "ACTIVE", expiresAt: parsed.newExpiresAt, renewedAt: new Date(), accreditationBlobUrl: parsed.newAccreditationBlobUrl ?? undefined },
          select: { id: true },
        });
        return { entityId: accreditationId, value: updated };
      },
    );
    revalidateTag("cpd-distribution", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/** Active (non-expired) PRC accreditation for a program, if any. Used by completeEnrollment. */
export async function validateCPDAccreditationForProgram(programId: string): Promise<{ valid: boolean; accreditationId: string | null; expiresAt: string | null }> {
  const now = new Date();
  const rec = await prisma.cPDAccreditationRecord.findFirst({
    where: { programId, status: { in: ["ACTIVE", "RENEWAL_PENDING"] }, expiresAt: { gt: now } },
    orderBy: { expiresAt: "desc" },
    select: { id: true, expiresAt: true },
  }).catch(() => null);
  return { valid: Boolean(rec), accreditationId: rec?.id ?? null, expiresAt: rec?.expiresAt.toISOString() ?? null };
}

// ---------- External CPD records & providers ----------

export async function createExternalCPDProvider(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = externalProviderCreateSchema.parse(input);
    const row = await withAudit(
      { action: "ce.provider.create", entityType: "ExternalCPDProvider", roles: [...PRC_ROLES, "CE_ADMINISTRATOR"] },
      async (tx) => {
        const created = await tx.externalCPDProvider.create({
          data: {
            name: data.name, description: data.description ?? null, contactEmail: data.contactEmail,
            contactPhone: data.contactPhone ?? null, website: data.website ?? null, address: data.address ?? null,
            prcAccreditationNumber: data.prcAccreditationNumber ?? null,
            prcAccreditedUntil: data.prcAccreditedUntil ?? null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function verifyExternalCPDProvider(providerId: string, input?: { accreditationNumber?: string; accreditedUntil?: string | Date | null }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ accreditationNumber: z.string().trim().optional(), accreditedUntil: z.coerce.date().nullable().optional() }).parse(input ?? {});
    const row = await withAudit(
      { action: "ce.provider.verify", entityType: "ExternalCPDProvider", roles: [...PRC_ROLES] },
      async (tx, actor) => {
        const updated = await tx.externalCPDProvider.update({
          where: { id: providerId },
          data: {
            isVerified: true, verifiedAt: new Date(), verifiedById: actor.id,
            ...(parsed.accreditationNumber ? { prcAccreditationNumber: parsed.accreditationNumber } : {}),
            ...(parsed.accreditedUntil !== undefined ? { prcAccreditedUntil: parsed.accreditedUntil } : {}),
          },
          select: { id: true },
        });
        return { entityId: providerId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/**
 * Submit an external/self-reported CPD record. Unverified records never
 * count toward PRC totals. Records from an unverified external provider are
 * rejected with PROVIDER_NOT_VERIFIED unless a PRC_LIAISON/ADMIN submits
 * with overrideUnverifiedProvider + verificationNote.
 */
export async function submitExternalCPDRecord(ceStudentId: string, input: unknown): Promise<ActionResult<{ id: string; verified: boolean }>> {
  try {
    const data = cpdRecordSchema.parse(input);
    const actor = await requireUser();
    const ce = await prisma.continuingEducationStudent.findUniqueOrThrow({ where: { id: ceStudentId } });
    const isSelf = ce.userId === actor.id;
    const isStaff = (CE_ADMIN_ROLES as readonly string[]).includes(actor.role) || (PRC_ROLES as readonly string[]).includes(actor.role);
    if (!isSelf && !isStaff) throw new ForbiddenError("You may only submit CPD records for yourself.");
    if (data.externalProviderId) {
      const provider = await prisma.externalCPDProvider.findUnique({ where: { id: data.externalProviderId } });
      if (provider && !provider.isVerified && !data.overrideUnverifiedProvider) {
        return { ok: false, error: { code: "PROVIDER_NOT_VERIFIED", status: 422, message: "External CPD provider is not verified. A PRC liaison must verify the provider (or override with a reason) first." } };
      }
      if (provider && !provider.isVerified && data.overrideUnverifiedProvider && !data.verificationNote?.trim()) {
        return { ok: false, error: { code: "OVERRIDE_REASON_REQUIRED", status: 422, message: "verificationNote is required when overriding an unverified provider." } };
      }
    }
    const row = await withAudit(
      { action: "ce.cpd.external.submit", entityType: "CPDRecord", roles: ["ADMIN", "CE_ADMINISTRATOR", "PRC_LIAISON", "STUDENT"] },
      async (tx) => {
        const created = await tx.cPDRecord.create({
          data: {
            ceStudentId, programId: data.programId, enrollmentId: data.enrollmentId ?? null,
            externalProviderId: data.externalProviderId ?? null,
            source: data.source, units: data.units,
            unitType: data.unitType ?? null, competencyArea: data.competencyArea ?? null,
            prcProfession: data.prcProfession, activityDate: data.activityDate,
            title: data.title, description: data.description ?? null,
            certificateBlobUrl: data.certificateBlobUrl ?? null, certificateNumber: data.certificateNumber ?? null,
            verificationNote: data.verificationNote ?? null,
            verified: false,
          },
          select: { id: true, verified: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("cpd-distribution", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function verifyCPDRecord(recordId: string, input: { verified: boolean; verificationNote?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ verified: z.boolean(), verificationNote: z.string().trim().optional() }).parse(input);
    const row = await withAudit(
      { action: "ce.cpd.external.verify", entityType: "CPDRecord", roles: [...PRC_ROLES] },
      async (tx, actor) => {
        const updated = await tx.cPDRecord.update({
          where: { id: recordId },
          data: {
            verified: parsed.verified,
            verifiedAt: parsed.verified ? new Date() : null,
            verifiedById: parsed.verified ? actor.id : null,
            verificationNote: parsed.verificationNote ?? undefined,
          },
          select: { id: true, ceStudentId: true },
        });
        return { entityId: recordId, value: { id: updated.id } };
      },
    );
    revalidateTag("cpd-distribution", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

// ---------- PRC report & summaries ----------

function csvEscape(v: string): string {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/**
 * PRC CPD report export (MANUAL EXPORT — PRC does not expose a public API;
 * the institution uploads this file to the PRC portal). Includes only
 * VERIFIED records + certificates; unverified units never count.
 */
export async function generatePRCCPDReport(input: unknown): Promise<ActionResult<{ csv: string; pdfBlobUrl: string; totalUnits: number; recordCount: number }>> {
  try {
    const data = prcReportSchema.parse(input);
    const actor = await requireUser();
    const ce = await prisma.continuingEducationStudent.findUniqueOrThrow({ where: { id: data.ceStudentId } });
    const isSelf = ce.userId === actor.id;
    const isStaff = (CE_ADMIN_ROLES as readonly string[]).includes(actor.role) || (PRC_ROLES as readonly string[]).includes(actor.role);
    if (!isSelf && !isStaff) throw new ForbiddenError("PRC CPD reports are available to the learner or CE/PRC staff.");
    const records = await prisma.cPDRecord.findMany({
      where: { ceStudentId: data.ceStudentId, prcProfession: data.prcProfession, verified: true, activityDate: { gte: data.periodStart, lte: data.periodEnd } },
      orderBy: { activityDate: "asc" },
    });
    const certificates = await prisma.cPDCertificate.findMany({
      where: { ceStudentId: data.ceStudentId, prcProfession: data.prcProfession, revokedAt: null, issuedAt: { gte: data.periodStart, lte: data.periodEnd } },
      orderBy: { issuedAt: "asc" },
    });
    const totalUnits = records.reduce((acc, r) => acc + Number(r.units), 0);
    const header = ["activityDate", "title", "source", "unitType", "competencyArea", "units", "certificateNumber", "verifiedAt", "verifiedBy"].join(",");
    const lines = records.map((r) => [
      r.activityDate.toISOString().slice(0, 10), r.title, r.source, r.unitType ?? "", r.competencyArea ?? "",
      String(r.units), r.certificateNumber ?? "", r.verifiedAt?.toISOString() ?? "", r.verifiedById ?? "",
    ].map(csvEscape).join(","));
    const csv = [header, ...lines, "", "certificates:", "certificateNumber,issuedAt,totalUnits,verificationCode",
      ...certificates.map((c) => [c.certificateNumber, c.issuedAt.toISOString(), String(c.totalUnits), c.verificationCode].map(csvEscape).join(",")),
      "", `TOTAL_VERIFIED_UNITS,${totalUnits}`].join("\n");

    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const page = doc.addPage([595, 842]);
    let y = 780;
    const line = (text: string, size = 11, f = font) => { page.drawText(text.slice(0, 110), { x: 50, y, size, font: f, color: rgb(0.1, 0.1, 0.1) }); y -= size + 7; };
    line("CPD RECORD REPORT (for PRC license renewal — manual portal upload)", 13, bold);
    line(`Learner: ${ce.lastName}, ${ce.firstName} (${ce.ceStudentNumber})`);
    line(`Profession: ${data.prcProfession} · Period: ${data.periodStart.toISOString().slice(0, 10)} to ${data.periodEnd.toISOString().slice(0, 10)}`);
    line(`Verified records: ${records.length} · Total units: ${totalUnits}`, 12, bold);
    for (const r of records.slice(0, 40)) line(`${r.activityDate.toISOString().slice(0, 10)} · ${r.title} · ${r.units} units`);
    for (const c of certificates.slice(0, 20)) line(`Certificate ${c.certificateNumber} · ${c.totalUnits} units · code ${c.verificationCode}`);
    const pdfBytes = await doc.save();
    const pdfBlobUrl = await storeFile(`ce/prc-reports/${data.ceStudentId}-${Date.now()}.pdf`, pdfBytes, "application/pdf");

    const row = await withAudit(
      { action: "ce.cpd.report.export", entityType: "CPDRecord", roles: ["ADMIN", "CE_ADMINISTRATOR", "PRC_LIAISON", "STUDENT"] },
      async (tx) => ({ entityId: data.ceStudentId, value: { csv, pdfBlobUrl, totalUnits, recordCount: records.length } }),
    );
    await notifyCEStudent(data.ceStudentId, { type: "ce.cpd.report.export", title: "PRC CPD report generated", body: `Your CPD report (${totalUnits} verified units) is ready. Upload it to the PRC portal manually — PRC has no public API.`, linkUrl: "/my-ce/cpd" }).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function getStudentCPDSummary(ceStudentId: string, prcProfession: string, licenseRenewalCycleYears = 3): Promise<Record<string, unknown>> {
  const actor = await requireUser();
  const ce = await prisma.continuingEducationStudent.findUniqueOrThrow({ where: { id: ceStudentId } });
  const isSelf = ce.userId === actor.id;
  const isStaff = (CE_ADMIN_ROLES as readonly string[]).includes(actor.role) || (PRC_ROLES as readonly string[]).includes(actor.role) || actor.role === "ADMIN";
  if (!isSelf && !isStaff) throw new ForbiddenError("CPD summary is available to the learner or CE/PRC staff.");
  const records = await prisma.cPDRecord.findMany({
    where: { ceStudentId, prcProfession, verified: true },
    select: { units: true, unitType: true, source: true },
  });
  const byUnitType: Record<string, number> = {};
  let total = 0;
  for (const r of records) {
    const u = Number(r.units);
    total += u;
    const k = r.unitType ?? "UNSPECIFIED";
    byUnitType[k] = (byUnitType[k] ?? 0) + u;
  }
  const certificates = await prisma.cPDCertificate.count({ where: { ceStudentId, prcProfession, revokedAt: null } }).catch(() => 0);
  return {
    ceStudentId,
    prcProfession,
    licenseRenewalCycleYears,
    totalVerifiedUnits: total,
    byUnitType,
    certificateCount: certificates,
    prcLicenseExpiresAt: ce.prcLicenseExpiresAt?.toISOString() ?? null,
  };
}
