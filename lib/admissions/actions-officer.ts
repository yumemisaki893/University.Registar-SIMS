"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import {
  applicationCycleCreateSchema, applicationCycleUpdateSchema, programSlotSchema, programSlotUpdateSchema,
  applicantEducationSchema, reasonSchema,
} from "@/lib/admissions/schemas";
import { assertApplicationEditable, ensureChecklistRows } from "@/lib/admissions/application";
import { recordApplicantFeePayment } from "@/lib/finance/applicant-payments";
import { notifyApplicant } from "@/lib/admissions/communications";
import { storeFile } from "@/lib/admissions/storage";
import { dec } from "@/lib/finance/money";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  return toActionError(err);
}

const OFFICER = ["ADMIN", "ADMISSIONS_OFFICER"] as const;

// ── Cycles & slots ──────────────────────────────────────────────────────────

export async function createApplicationCycle(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = applicationCycleCreateSchema.parse(input);
    const row = await withAudit(
      { action: "admissions.cycle.create", entityType: "ApplicationCycle", roles: [...OFFICER] },
      async (tx, actor) => {
        const created = await tx.applicationCycle.create({
          data: {
            code: data.code, label: data.label, academicYear: data.academicYear, semester: data.semester,
            termId: data.termId ?? null, campusId: data.campusId ?? null,
            opensAt: data.opensAt, closesAt: data.closesAt, decisionBy: data.decisionBy,
            acceptanceBy: data.acceptanceBy, enrollmentStart: data.enrollmentStart, enrollmentEnd: data.enrollmentEnd,
            applicantTypesJson: data.applicantTypesJson as never,
            applicationFeeAmount: data.applicationFeeAmount !== undefined ? (dec(data.applicationFeeAmount) as never) : null,
            applicationFeeWaived: data.applicationFeeWaived,
            createdById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateApplicationCycle(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = applicationCycleUpdateSchema.parse(input);
    const row = await withAudit(
      { action: "admissions.cycle.update", entityType: "ApplicationCycle", roles: [...OFFICER] },
      async (tx) => {
        const updated = await tx.applicationCycle.update({
          where: { id },
          data: {
            ...(data.label !== undefined ? { label: data.label } : {}),
            ...(data.opensAt !== undefined ? { opensAt: data.opensAt } : {}),
            ...(data.closesAt !== undefined ? { closesAt: data.closesAt } : {}),
            ...(data.decisionBy !== undefined ? { decisionBy: data.decisionBy } : {}),
            ...(data.acceptanceBy !== undefined ? { acceptanceBy: data.acceptanceBy } : {}),
            ...(data.enrollmentStart !== undefined ? { enrollmentStart: data.enrollmentStart } : {}),
            ...(data.enrollmentEnd !== undefined ? { enrollmentEnd: data.enrollmentEnd } : {}),
            ...(data.applicationFeeWaived !== undefined ? { applicationFeeWaived: data.applicationFeeWaived } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function archiveApplicationCycle(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "admissions.cycle.archive", entityType: "ApplicationCycle", roles: [...OFFICER] },
      async (tx) => {
        const updated = await tx.applicationCycle.update({ where: { id }, data: { isActive: false }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/** Clone a cycle (new code/dates supplied) including program slots. */
export async function cloneApplicationCycle(sourceId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = applicationCycleCreateSchema.parse(input);
    const source = await prisma.applicationCycle.findUniqueOrThrow({
      where: { id: sourceId },
      include: { slots: true },
    });
    const row = await withAudit(
      { action: "admissions.cycle.create", entityType: "ApplicationCycle", roles: [...OFFICER] },
      async (tx, actor) => {
        const created = await tx.applicationCycle.create({
          data: {
            code: data.code, label: data.label, academicYear: data.academicYear, semester: data.semester,
            termId: data.termId ?? source.termId, campusId: data.campusId ?? source.campusId,
            opensAt: data.opensAt, closesAt: data.closesAt, decisionBy: data.decisionBy,
            acceptanceBy: data.acceptanceBy, enrollmentStart: data.enrollmentStart, enrollmentEnd: data.enrollmentEnd,
            applicantTypesJson: data.applicantTypesJson as never,
            applicationFeeAmount: data.applicationFeeAmount !== undefined ? (dec(data.applicationFeeAmount) as never) : source.applicationFeeAmount,
            applicationFeeWaived: data.applicationFeeWaived,
            createdById: actor.id,
          },
          select: { id: true },
        });
        if (source.slots.length) {
          await tx.programSlot.createMany({
            data: source.slots.map((s) => ({
              cycleId: created.id, program: s.program, yearLevel: s.yearLevel, quota: s.quota,
              reservedSlotsJson: s.reservedSlotsJson, checklistOverridesJson: s.checklistOverridesJson,
              waitlistEnabled: s.waitlistEnabled, waitlistMax: s.waitlistMax, isActive: s.isActive,
            }) as never),
          });
        }
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function createProgramSlot(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = programSlotSchema.parse(input);
    const row = await withAudit(
      { action: "admissions.slot.create", entityType: "ProgramSlot", roles: [...OFFICER] },
      async (tx) => {
        const created = await tx.programSlot.create({
          data: {
            cycleId: data.cycleId, program: data.program, yearLevel: data.yearLevel, quota: data.quota,
            reservedSlotsJson: (data.reservedSlotsJson ?? null) as never,
            checklistOverridesJson: (data.checklistOverridesJson ?? null) as never,
            waitlistEnabled: data.waitlistEnabled, waitlistMax: data.waitlistMax, isActive: data.isActive,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateProgramSlot(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = programSlotUpdateSchema.parse(input);
    const row = await withAudit(
      { action: "admissions.slot.update", entityType: "ProgramSlot", roles: [...OFFICER] },
      async (tx) => {
        const updated = await tx.programSlot.update({
          where: { id },
          data: {
            ...(data.quota !== undefined ? { quota: data.quota } : {}),
            ...(data.waitlistMax !== undefined ? { waitlistMax: data.waitlistMax } : {}),
            ...(data.waitlistEnabled !== undefined ? { waitlistEnabled: data.waitlistEnabled } : {}),
            ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
            ...(data.reservedSlotsJson !== undefined ? { reservedSlotsJson: data.reservedSlotsJson as never } : {}),
            ...(data.checklistOverridesJson !== undefined ? { checklistOverridesJson: data.checklistOverridesJson as never } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

// ── Documents ───────────────────────────────────────────────────────────────

export async function verifyApplicationDocument(documentId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "application.document.verify", entityType: "ApplicationDocument", roles: [...OFFICER] },
      async (tx, actor) => {
        const updated = await tx.applicationDocument.update({
          where: { id: documentId },
          data: { requirementStatus: "VERIFIED", verifiedAt: new Date(), verifiedById: actor.id, rejectionReason: null },
          include: { application: { select: { applicantId: true, status: true } } },
        });
        if (updated.application.status === "SUBMITTED") {
          await tx.application.update({ where: { id: updated.applicationId }, data: { status: "UNDER_REVIEW" } });
        }
        return { entityId: documentId, value: { id: updated.id } };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function rejectApplicationDocument(documentId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { reason: r } = reasonSchema.parse({ reason });
    const doc = await prisma.applicationDocument.findUniqueOrThrow({ where: { id: documentId }, include: { application: { select: { applicantId: true } } } });
    const row = await withAudit(
      { action: "application.document.reject", entityType: "ApplicationDocument", roles: [...OFFICER] },
      async (tx, actor) => {
        const updated = await tx.applicationDocument.update({
          where: { id: documentId },
          data: { requirementStatus: "REJECTED", rejectionReason: r, verifiedById: actor.id, verifiedAt: new Date() },
          select: { id: true },
        });
        return { entityId: documentId, value: updated };
      },
    );
    await notifyApplicant(doc.application.applicantId, "application.documents_missing", {
      title: "Document needs attention",
      body: `One of your uploaded documents was rejected: ${r}. Please re-upload it from your portal.`,
    }).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/** Officer uploads a document on behalf of the applicant (in-person intake). */
export async function uploadDocumentOnBehalf(
  applicationId: string,
  documentCode: string,
  file: { name: string; type: string; size: number; bytes: number[] },
): Promise<ActionResult<{ id: string; blobUrl: string }>> {
  try {
    await requireRole("ADMIN", "ADMISSIONS_OFFICER");
    const meta = z.object({
      documentCode: z.string().min(1),
      mimeType: z.enum(["application/pdf", "image/jpeg", "image/png"]),
      sizeBytes: z.number().max(10 * 1024 * 1024),
    }).parse({ documentCode, mimeType: file.type, sizeBytes: file.size });
    const app = await prisma.application.findUniqueOrThrow({ where: { id: applicationId } });
    assertApplicationEditable(app.status);
    const blobUrl = await storeFile(
      `applications/${app.id}/${meta.documentCode}/${Date.now()}-${file.name.replace(/[^\w.\- ]/g, "_")}`,
      new Uint8Array(file.bytes), meta.mimeType,
    );
    const row = await prisma.applicationDocument.upsert({
      where: { applicationId_documentCode: { applicationId: app.id, documentCode: meta.documentCode } },
      update: { blobUrl, requirementStatus: "UPLOADED", uploadedAt: new Date(), rejectionReason: null },
      create: {
        applicationId: app.id, documentCode: meta.documentCode, label: meta.documentCode.replace(/_/g, " "),
        blobUrl, requirementStatus: "UPLOADED", uploadedAt: new Date(), isRequired: true,
      },
    });
    const { writeAudit } = await import("@/lib/audit/log");
    const actor = await requireRole("ADMIN", "ADMISSIONS_OFFICER");
    await writeAudit({
      actorId: actor.id, action: "application.document.upload", entityType: "ApplicationDocument",
      entityId: row.id, after: { documentCode: meta.documentCode, onBehalf: true },
    }).catch(() => undefined);
    return { ok: true, data: { id: row.id, blobUrl } };
  } catch (err) { return fail(err); }
}

// ── Education verification ──────────────────────────────────────────────────

export async function verifyEducation(educationId: string, verified: boolean, note?: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "application.document.verify", entityType: "ApplicantEducation", roles: [...OFFICER] },
      async (tx, actor) => {
        const updated = await tx.applicantEducation.update({
          where: { id: educationId },
          data: { verified, verifiedById: actor.id, verifiedAt: verified ? new Date() : null, verificationNote: note ?? null },
          select: { id: true },
        });
        return { entityId: educationId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function addEducationByOfficer(applicantId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = applicantEducationSchema.parse(input);
    const row = await prisma.applicantEducation.create({ data: { ...data, applicantId } });
    return { ok: true, data: { id: row.id } };
  } catch (err) { return fail(err); }
}

// ── Fees ────────────────────────────────────────────────────────────────────

const feeRecordSchema = z.object({
  amount: z.coerce.number().positive(),
  referenceNumber: z.string().trim().min(1),
  method: z.enum(["APPLICATION_FEE", "RESERVATION_FEE"]).default("APPLICATION_FEE"),
});

export async function recordApplicationFee(applicationId: string, input: unknown): Promise<ActionResult<{ paymentId: string }>> {
  try {
    const actor = await requireRole("ADMIN", "ADMISSIONS_OFFICER", "FINANCE");
    const data = feeRecordSchema.parse(input);
    const app = await prisma.application.findUniqueOrThrow({ where: { id: applicationId } });
    const result = await recordApplicantFeePayment({
      applicantId: app.applicantId,
      applicationId,
      amount: String(data.amount),
      referenceNumber: data.referenceNumber,
      method: data.method,
      actorId: actor.id,
      actorKind: "STAFF",
    });
    if (data.method === "RESERVATION_FEE") {
      await prisma.offer.updateMany({
        where: { applicationId },
        data: { reservationPaidAt: new Date() },
      }).catch(() => undefined);
    }
    return { ok: true, data: result };
  } catch (err) { return fail(err); }
}

// ── Pre-created artifacts (migrated at conversion) ──────────────────────────

const transferPreSchema = z.object({
  externalInstitution: z.string().min(1),
  externalSubjectCode: z.string().min(1),
  externalSubjectTitle: z.string().min(1),
  externalUnits: z.coerce.number().int().min(1),
  externalGrade: z.string().min(1),
  externalSchoolYear: z.string().min(1),
  mappedSubjectId: z.string().optional(),
});

export async function preCreateTransferCredit(applicationId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN", "ADMISSIONS_OFFICER", "REGISTRAR");
    const data = transferPreSchema.parse(input);
    const app = await prisma.application.findUniqueOrThrow({ where: { id: applicationId } });
    const row = await prisma.transferCredit.create({
      data: {
        studentId: null, applicantId: app.applicantId, applicationId,
        externalInstitution: data.externalInstitution,
        externalSubjectCode: data.externalSubjectCode,
        externalSubjectTitle: data.externalSubjectTitle,
        externalUnits: data.externalUnits,
        externalGrade: data.externalGrade,
        externalSchoolYear: data.externalSchoolYear,
        mappedSubjectId: data.mappedSubjectId ?? null,
        status: "SUBMITTED",
      },
      select: { id: true },
    });
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

const grantPreSchema = z.object({
  scholarshipId: z.string().min(1),
  academicYear: z.string().min(1),
  termId: z.string().optional(),
});

export async function preApproveScholarshipGrant(applicationId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN", "ADMISSIONS_OFFICER", "FINANCE");
    const data = grantPreSchema.parse(input);
    const app = await prisma.application.findUniqueOrThrow({ where: { id: applicationId } });
    const row = await withAudit(
      { action: "application.update", entityType: "ScholarshipGrant", roles: ["ADMIN", "ADMISSIONS_OFFICER", "FINANCE"] },
      async (tx, actor) => {
        const created = await tx.scholarshipGrant.create({
          data: {
            scholarshipId: data.scholarshipId,
            studentId: null,
            applicantId: app.applicantId,
            termId: data.termId ?? null,
            academicYear: data.academicYear,
            status: "APPROVED",
            approvedById: actor.id,
            approvedAt: new Date(),
          } as never,
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

// ── SHIFTEE good-standing check (Phase 7 holds + conduct) ───────────────────

export async function checkShifteeStanding(applicationId: string): Promise<ActionResult<{ clear: boolean; detail: string }>> {
  try {
    await requireRole("ADMIN", "ADMISSIONS_OFFICER", "REGISTRAR");
    const app = await prisma.application.findUniqueOrThrow({
      where: { id: applicationId },
      include: { applicant: true },
    });
    const student = app.applicant.lrn
      ? await prisma.student.findFirst({ where: { lrn: app.applicant.lrn }, select: { id: true } })
      : await prisma.student.findFirst({ where: { email: app.applicant.email }, select: { id: true } });
    if (!student) return { ok: true, data: { clear: false, detail: "No current student record matched by LRN/email." } };
    const [holds, sanctions] = await Promise.all([
      prisma.hold.count({ where: { studentId: student.id, releasedAt: null } }),
      prisma.disciplinarySanction.count({ where: { status: "ACTIVE", case: { incident: { studentId: student.id } } } }),
    ]);
    const clear = holds === 0 && sanctions === 0;
    if (clear) {
      await ensureChecklistRows(applicationId);
      await prisma.applicationDocument.upsert({
        where: { applicationId_documentCode: { applicationId, documentCode: "CURRENT_STUDENT_CLEARANCE" } },
        update: { requirementStatus: "VERIFIED", verifiedAt: new Date() },
        create: {
          applicationId, documentCode: "CURRENT_STUDENT_CLEARANCE",
          label: "Current Student Clearance (good standing)", requirementStatus: "VERIFIED",
          verifiedAt: new Date(), isRequired: true,
        },
      });
    }
    return { ok: true, data: { clear, detail: clear ? "Student in good standing (no active holds/sanctions)." : `Blocked: ${holds} active hold(s), ${sanctions} active sanction(s).` } };
  } catch (err) { return fail(err); }
}
