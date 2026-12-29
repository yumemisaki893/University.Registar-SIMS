import "server-only";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { resolveChecklist } from "@/lib/admissions/checklists";

/** Thrown when a mutation targets an application past the editable window. */
export class ApplicationNotEditableError extends Error {
  code = "APPLICATION_NOT_EDITABLE";
  status = 409;
  constructor(status: string) {
    super(`Application in status ${status} can no longer be modified.`);
    this.name = "ApplicationNotEditableError";
  }
}

/** Statuses in which the applicant/officer may still edit the application. */
export const EDITABLE_STATUSES = ["DRAFT", "SUBMITTED", "DOCUMENTS_INCOMPLETE"] as const;

export function assertApplicationEditable(status: string): void {
  if (!(EDITABLE_STATUSES as readonly string[]).includes(status)) {
    throw new ApplicationNotEditableError(status);
  }
}

/** Allocate the next application number inside a transaction: APP-{year}-{seq:06d}. */
export async function nextApplicationNumber(
  tx: Prisma.TransactionClient,
  cycle: { id: string; code: string },
): Promise<string> {
  const counter = await tx.applicationNumberCounter.upsert({
    where: { cycleId: cycle.id },
    update: { lastValue: { increment: 1 } },
    create: { cycleId: cycle.id, lastValue: 1 },
  });
  const year = new Date().getFullYear();
  return `APP-${year}-${String(counter.lastValue).padStart(6, "0")}`;
}

/** Allocate the next offer number inside a transaction: OFR-{year}-{seq:06d}. */
export async function nextOfferNumber(tx: Prisma.TransactionClient): Promise<string> {
  const year = new Date().getFullYear();
  const counter = await tx.offerNumberCounter.upsert({
    where: { year },
    update: { lastValue: { increment: 1 } },
    create: { year, lastValue: 1 },
  });
  return `OFR-${year}-${String(counter.lastValue).padStart(6, "0")}`;
}

export interface CompletenessItem {
  documentCode: string;
  label: string;
  required: boolean;
  status: string;
}
export interface CompletenessResult {
  total: number;
  completed: number;
  missing: string[];
  items: CompletenessItem[];
}

/**
 * Join the checklist definition with ApplicationDocument rows.
 * A required item counts complete when UPLOADED/VERIFIED (or NOT_APPLICABLE);
 * system-generated items (fee receipt, permit) are complete only when an
 * officer/system has attached them (VERIFIED) — fee gate handled separately.
 */
export async function computeApplicationCompleteness(applicationId: string): Promise<CompletenessResult> {
  const app = await prisma.application.findUniqueOrThrow({
    where: { id: applicationId },
    include: { cycle: true, documents: true },
  });
  const slot = await prisma.programSlot.findFirst({
    where: { cycleId: app.cycleId, program: app.program, yearLevel: app.yearLevel },
    select: { checklistOverridesJson: true },
  });
  const defs = resolveChecklist(app.applicantType, slot?.checklistOverridesJson);
  const byCode = new Map(app.documents.map((d) => [d.documentCode, d]));
  const items: CompletenessItem[] = defs.map((d) => ({
    documentCode: d.documentCode,
    label: d.label,
    required: d.required,
    status: byCode.get(d.documentCode)?.requirementStatus ?? "PENDING",
  }));
  // Fee receipt requirement is dynamic: required only when the cycle charges a fee.
  const feeRequired = !app.cycle.applicationFeeWaived && app.cycle.applicationFeeAmount !== null;
  for (const item of items) {
    if (item.documentCode === "APPLICATION_FEE_RECEIPT") item.required = feeRequired;
    if (item.documentCode === "CURRENT_STUDENT_CLEARANCE") item.required = true;
  }
  const requiredItems = items.filter((i) => i.required);
  const completed = requiredItems.filter((i) => ["UPLOADED", "VERIFIED", "NOT_APPLICABLE"].includes(i.status)).length;
  return {
    total: requiredItems.length,
    completed,
    missing: requiredItems
      .filter((i) => !["UPLOADED", "VERIFIED", "NOT_APPLICABLE"].includes(i.status))
      .map((i) => i.documentCode),
    items,
  };
}

/** Immutable snapshot captured at submission (and reused as conversion provenance). */
export async function snapshotApplication(applicationId: string) {
  const app = await prisma.application.findUniqueOrThrow({
    where: { id: applicationId },
    include: {
      applicant: { include: { guardians: true, educationHistory: true } },
      cycle: true,
      documents: true,
    },
  });
  const completeness = await computeApplicationCompleteness(applicationId);
  return JSON.parse(JSON.stringify({
    applicationId: app.id,
    applicationNumber: app.applicationNumber,
    applicantType: app.applicantType,
    program: app.program,
    yearLevel: app.yearLevel,
    cycleCode: app.cycle.code,
    applicant: {
      id: app.applicant.id,
      firstName: app.applicant.firstName,
      middleName: app.applicant.middleName,
      lastName: app.applicant.lastName,
      suffix: app.applicant.suffix,
      email: app.applicant.email,
      dateOfBirth: app.applicant.dateOfBirth,
      gender: app.applicant.gender,
      mobileNumber: app.applicant.mobileNumber,
      address: app.applicant.address,
      city: app.applicant.city,
      province: app.applicant.province,
      region: app.applicant.region,
      nationality: app.applicant.nationality,
      lrn: app.applicant.lrn,
      isInternational: app.applicant.isInternational,
      passportNumber: app.applicant.passportNumber,
      visaStatus: app.applicant.visaStatus,
      photoUrl: app.applicant.photoUrl,
    },
    guardians: app.applicant.guardians,
    educationHistory: app.applicant.educationHistory,
    documents: app.documents.map((d) => ({
      documentCode: d.documentCode, label: d.label, requirementStatus: d.requirementStatus, blobUrl: d.blobUrl,
    })),
    completeness: { total: completeness.total, completed: completeness.completed, missing: completeness.missing },
    capturedAt: new Date().toISOString(),
  })) as Record<string, unknown>;
}

/** Ensure ApplicationDocument rows exist for every checklist item. */
export async function ensureChecklistRows(applicationId: string): Promise<void> {
  const app = await prisma.application.findUniqueOrThrow({
    where: { id: applicationId },
    include: { documents: true },
  });
  const slot = await prisma.programSlot.findFirst({
    where: { cycleId: app.cycleId, program: app.program, yearLevel: app.yearLevel },
    select: { checklistOverridesJson: true },
  });
  const defs = resolveChecklist(app.applicantType, slot?.checklistOverridesJson);
  const existing = new Set(app.documents.map((d) => d.documentCode));
  const missing = defs.filter((d) => !existing.has(d.documentCode));
  if (missing.length) {
    await prisma.applicationDocument.createMany({
      data: missing.map((d) => ({
        applicationId, documentCode: d.documentCode, label: d.label, isRequired: d.required,
      })),
      skipDuplicates: true,
    });
  }
}
