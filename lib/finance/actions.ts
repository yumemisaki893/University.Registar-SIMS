"use server";

import { revalidateTag } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { notifyStudent } from "@/lib/notifications/send";
import { computeAssessmentValue, type ComputedAssessment } from "@/lib/finance/assessment";
import { dec } from "@/lib/finance/money";
import type { Prisma } from "@/generated/prisma/client";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

class NoFeeStructureError extends Error {
  readonly code = "NO_FEE_STRUCTURE" as const;
  constructor(message = "No active fee structure found for this student/term.") {
    super(message);
    this.name = "NoFeeStructureError";
  }
}

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof NoFeeStructureError) {
    return { ok: false, error: { code: "NO_FEE_STRUCTURE", status: 409, message: err.message } };
  }
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  return toActionError(err);
}

function invalidateFinance() {
  revalidateTag("finance-receivables", "max");
  revalidateTag("finance-aging", "max");
  revalidateTag("dashboard-stats", "max");
}

export async function resolveFeeStructure(studentId: string, termId: string) {
  const [student, term] = await Promise.all([
    prisma.student.findUniqueOrThrow({ where: { id: studentId } }),
    prisma.term.findUniqueOrThrow({ where: { id: termId } }),
  ]);
  const candidates = await prisma.feeStructure.findMany({
    where: {
      isActive: true,
      academicYear: term.academicYear,
      OR: [{ program: student.program }, { program: "*" }],
      AND: [{ OR: [{ yearLevel: null }, { yearLevel: student.yearLevel }] }],
    },
    include: { feeItems: true },
    orderBy: { createdAt: "desc" },
  });
  const applicable = candidates.find(
    (c) => c.effectiveFrom <= term.startDate && (!c.effectiveUntil || c.effectiveUntil >= term.startDate),
  );
  return { student, term, feeStructure: applicable ?? null };
}

export async function computeForStudentTerm(studentId: string, termId: string): Promise<ComputedAssessment & { feeStructureId: string | null; consolidation?: { fineIds: string[]; billingIds: string[] } }> {
  const { student, feeStructure } = await resolveFeeStructure(studentId, termId);
  if (!feeStructure) throw new NoFeeStructureError();
  const [enrollments, discounts, grants] = await Promise.all([
    prisma.enrollment.findMany({
      where: { studentId, termId, softDeleted: false, status: "ENROLLED" },
      include: { section: { include: { subject: true } } },
    }),
    prisma.studentDiscount.findMany({
      where: { studentId, status: "APPROVED", OR: [{ termId: null }, { termId }] },
      include: { discount: true },
    }),
    prisma.scholarshipGrant.findMany({
      where: { studentId, status: { in: ["APPROVED", "DISBURSED", "LIQUIDATED"] }, OR: [{ termId: null }, { termId }] },
      include: { scholarship: true },
    }),
  ]);
  const totalUnits = enrollments.reduce((s, e) => s + e.section.subject.units, 0);
  const institutionType = process.env.INSTITUTION_TYPE ?? "PRIVATE";
  const ra10931 = grants.some((g) => g.scholarship.code === "TES" || g.scholarship.type === "SUBSIDY");
  const computed = computeAssessmentValue({
    tuitionPerUnit: feeStructure.tuitionPerUnit.toFixed(2),
    totalUnits,
    studentYearLevel: student.yearLevel,
    feeItems: feeStructure.feeItems.map((f) => ({
      code: f.code, name: f.name, amount: f.amount.toFixed(2), category: f.category,
      mandatory: f.mandatory, perUnit: f.perUnit, appliesToYearLevel: f.appliesToYearLevel,
    })),
    discounts: discounts.map((d) => ({
      code: d.discount.code, type: d.discount.type, value: d.discount.value.toFixed(2),
      appliesTo: d.discount.appliesTo,
    })),
    grants: grants.map((g) => ({
      scholarshipCode: g.scholarship.code,
      coverage: (g.scholarship.coverageJson ?? {}) as Record<string, unknown>,
    })),
    institutionType,
    ra10931Applies: ra10931,
  });
  // Phase 12 consolidation hooks (BREAKING Phase 8 contract — flagged in PHASE12_CAMPUS.md):
  // when LIBRARY_FINES_CONSOLIDATE / DORM_BILLING_CONSOLIDATE are true, unpaid fines and
  // dorm billings are added as line items; assess txs stamp consolidatedAt/AssessmentId.
  const consolidation: { fineIds: string[]; billingIds: string[] } = { fineIds: [], billingIds: [] };
  let added = dec(0);
  if (process.env.LIBRARY_FINES_CONSOLIDATE === "true") {
    const fines = await prisma.libraryFine.findMany({
      where: { status: "UNPAID", consolidatedAt: null, borrowing: { studentId } },
      select: { id: true, amount: true, type: true },
    }).catch(() => []);
    for (const f of fines) {
      added = added.plus(f.amount);
      consolidation.fineIds.push(f.id);
      computed.lineItems.push({ kind: "LIBRARY_FINE", label: `Library fine (${f.type})`, amount: f.amount.toFixed(2), fineId: f.id });
    }
  }
  if (process.env.DORM_BILLING_CONSOLIDATE === "true") {
    const billings = await prisma.dormitoryBilling.findMany({
      where: { status: "PENDING", consolidatedAt: null, assignment: { studentId } },
      select: { id: true, amount: true, billingMonth: true },
    }).catch(() => []);
    for (const b of billings) {
      added = added.plus(b.amount);
      consolidation.billingIds.push(b.id);
      computed.lineItems.push({ kind: "DORMITORY_BILLING", label: `Dormitory billing ${b.billingMonth.toISOString().slice(0, 7)}`, amount: b.amount.toFixed(2), billingId: b.id });
    }
  }
  if (added.gt(0)) {
    computed.totalAssessed = dec(computed.totalAssessed).plus(added).toFixed(2);
  }
  return { ...computed, feeStructureId: feeStructure.id, consolidation };
}

/** Persist computed assessment (create or update). Caller supplies audit actor handling. */
export async function assessStudentTerm(
  studentId: string,
  termId: string,
  force = false,
): Promise<ActionResult<Record<string, unknown>>> {
  try {
    await requireRole("FINANCE", "ADMIN", "REGISTRAR");
    const existing = await prisma.feeAssessment.findUnique({ where: { studentId_termId: { studentId, termId } } });
    if (existing && !force) {
      return { ok: true, data: JSON.parse(JSON.stringify(existing)) as Record<string, unknown> };
    }
    const computed = await computeForStudentTerm(studentId, termId);
    const actor = await requireUser();
    const result = await withAudit(
      { action: "assessment.compute", entityType: "FeeAssessment", roles: ["FINANCE", "ADMIN", "REGISTRAR"], loadBefore: async () => existing },
      async (tx) => {
        if (existing) {
          const paid = existing.amountPaid;
          const total = dec(computed.totalAssessed);
          const balance = total.minus(paid);
          const row = await tx.feeAssessment.update({
            where: { id: existing.id },
            data: {
              feeStructureId: computed.feeStructureId,
              totalUnits: computed.totalUnits,
              tuitionAmount: computed.tuitionAmount as never,
              feesAmount: computed.feesAmount as never,
              discountAmount: computed.discountAmount as never,
              scholarshipAmount: computed.scholarshipAmount as never,
              totalAssessed: total.toFixed(2) as never,
              balance: balance.toFixed(2) as never,
              status: balance.lte(0) && paid.gt(0) ? "FULLY_PAID" : paid.gt(0) ? "PARTIALLY_PAID" : existing.status === "CANCELLED" ? "CANCELLED" : "ASSESSED",
              lineItemsJson: computed.lineItems as never,
              createdById: actor.id,
            },
          });
          return { entityId: row.id, value: row };
        }
        const row = await tx.feeAssessment.create({
          data: {
            studentId,
            termId,
            feeStructureId: computed.feeStructureId,
            totalUnits: computed.totalUnits,
            tuitionAmount: computed.tuitionAmount as never,
            feesAmount: computed.feesAmount as never,
            discountAmount: computed.discountAmount as never,
            scholarshipAmount: computed.scholarshipAmount as never,
            totalAssessed: computed.totalAssessed as never,
            balance: computed.totalAssessed as never,
            lineItemsJson: computed.lineItems as never,
            createdById: actor.id,
          },
        });
        return { entityId: row.id, value: row };
      },
    );
    // Phase 12: stamp consolidated fines/billings (idempotent via consolidatedAt null guard).
    if (computed.consolidation) {
      const assessmentId = (result as { id: string }).id;
      if (computed.consolidation.fineIds.length) {
        await prisma.libraryFine.updateMany({
          where: { id: { in: computed.consolidation.fineIds }, consolidatedAt: null },
          data: { consolidatedAt: new Date(), consolidatedAssessmentId: assessmentId },
        }).catch(() => undefined);
      }
      if (computed.consolidation.billingIds.length) {
        await prisma.dormitoryBilling.updateMany({
          where: { id: { in: computed.consolidation.billingIds }, consolidatedAt: null },
          data: { consolidatedAt: new Date(), assessmentId },
        }).catch(() => undefined);
      }
    }
    invalidateFinance();
    return { ok: true, data: JSON.parse(JSON.stringify(result)) as Record<string, unknown> };
  } catch (err) {
    return fail(err);
  }
}

/** Internal recompute for enrollment/grade/discount/grant triggers (no role gate; actor threaded explicitly). */
export async function recomputeIfExists(actorId: string, studentId: string, termId: string): Promise<void> {
  const existing = await prisma.feeAssessment.findUnique({ where: { studentId_termId: { studentId, termId } } });
  if (!existing || existing.status === "CANCELLED") return;
  const computed = await computeForStudentTerm(studentId, termId).catch(() => null);
  if (!computed) return;
  await prisma.$transaction(async (tx) => {
    const total = dec(computed.totalAssessed);
    const paid = existing.amountPaid;
    const balance = total.minus(paid);
    await tx.feeAssessment.update({
      where: { id: existing.id },
      data: {
        totalUnits: computed.totalUnits,
        tuitionAmount: computed.tuitionAmount as never,
        feesAmount: computed.feesAmount as never,
        discountAmount: computed.discountAmount as never,
        scholarshipAmount: computed.scholarshipAmount as never,
        totalAssessed: total.toFixed(2) as never,
        balance: balance.toFixed(2) as never,
        status: balance.lte(0) && paid.gt(0) ? "FULLY_PAID" : paid.gt(0) ? "PARTIALLY_PAID" : "ASSESSED",
        lineItemsJson: computed.lineItems as never,
      },
    });
    await writeAudit({
      actorId,
      action: "assessment.compute",
      entityType: "FeeAssessment",
      entityId: existing.id,
      before: { totalAssessed: existing.totalAssessed.toFixed(2) },
      after: { totalAssessed: computed.totalAssessed, trigger: "recompute" },
      tx,
    });
  });
  invalidateFinance();
}

export async function assessCohort(termId: string, filter?: { program?: string; yearLevel?: number }): Promise<ActionResult<{ assessed: number; skipped: number }>> {
  try {
    await requireRole("FINANCE", "ADMIN");
    const students = await prisma.student.findMany({
      where: {
        softDeleted: false,
        enrollments: { some: { termId, status: "ENROLLED", softDeleted: false } },
        ...(filter?.program ? { program: filter.program } : {}),
        ...(filter?.yearLevel ? { yearLevel: filter.yearLevel } : {}),
      },
      select: { id: true },
      take: 5001,
    });
    if (students.length > 5000) throw new Error("Cohort exceeds the 5,000-student cap per run.");
    let assessed = 0;
    let skipped = 0;
    for (const s of students) {
      const r = await assessStudentTerm(s.id, termId, true);
      if (r.ok) assessed += 1;
      else skipped += 1;
    }
    const actor = await requireUser();
    await writeAudit({ actorId: actor.id, action: "assessment.batch.compute", entityType: "Term", entityId: termId, after: { assessed, skipped, filter: filter ?? {} } });
    return { ok: true, data: { assessed, skipped } };
  } catch (err) {
    return fail(err);
  }
}

export async function voidAssessment(assessmentId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN");
    const parsed = z.string().trim().min(1, "A void reason is required.").parse(reason);
    const before = await prisma.feeAssessment.findUniqueOrThrow({ where: { id: assessmentId } });
    if (!before.amountPaid.isZero()) throw new Error("Only assessments with no payments can be voided.");
    await withAudit(
      { action: "assessment.void", entityType: "FeeAssessment", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.feeAssessment.update({ where: { id: assessmentId }, data: { status: "CANCELLED" } });
        return { entityId: assessmentId, value: { id: assessmentId, reason: parsed } };
      },
    );
    invalidateFinance();
    return { ok: true, data: { id: assessmentId } };
  } catch (err) {
    return fail(err);
  }
}

// ---------- Fee structures ----------

const feeItemSchema = z.object({
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  amount: z.coerce.number().min(0),
  category: z.enum(["TUITION", "MISC", "LABORATORY", "LIBRARY", "ATHLETIC", "MEDICAL", "ID_CARD", "TECHNOLOGY", "DEVELOPMENT", "DORMITORY", "NSTP", "OTHER"]),
  mandatory: z.boolean().default(true),
  perUnit: z.boolean().default(false),
  refundable: z.boolean().default(false),
  appliesToYearLevel: z.array(z.coerce.number().int()).default([]),
});

const feeStructureSchema = z.object({
  program: z.string().trim().min(1),
  curriculumVersion: z.string().trim().optional(),
  yearLevel: z.coerce.number().int().min(1).max(6).optional(),
  academicYear: z.string().trim().min(1),
  tuitionPerUnit: z.coerce.number().min(0),
  currency: z.string().default("PHP"),
  effectiveFrom: z.coerce.date(),
  effectiveUntil: z.coerce.date().optional(),
  feeItems: z.array(feeItemSchema).default([]),
});

export async function createFeeStructure(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = feeStructureSchema.parse(input);
    const result = await withAudit(
      { action: "fee.structure.create", entityType: "FeeStructure", roles: ["FINANCE", "ADMIN"] },
      async (tx, actor) => {
        const row = await tx.feeStructure.create({
          data: {
            program: data.program,
            curriculumVersion: data.curriculumVersion ?? null,
            yearLevel: data.yearLevel ?? null,
            academicYear: data.academicYear,
            tuitionPerUnit: dec(String(data.tuitionPerUnit)) as never,
            currency: data.currency,
            effectiveFrom: data.effectiveFrom,
            effectiveUntil: data.effectiveUntil ?? null,
            createdById: actor.id,
            feeItems: { create: data.feeItems.map((f) => ({ ...f, amount: dec(String(f.amount)) as never })) },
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

export async function cloneFeeStructure(id: string, newAcademicYear: string, tuitionPerUnit?: number): Promise<ActionResult<{ id: string }>> {
  try {
    const ay = z.string().trim().min(1).parse(newAcademicYear);
    const source = await prisma.feeStructure.findUniqueOrThrow({ where: { id }, include: { feeItems: true } });
    const result = await withAudit(
      { action: "fee.structure.create", entityType: "FeeStructure", roles: ["FINANCE", "ADMIN"], loadBefore: async () => ({ clonedFrom: id, academicYear: ay }) },
      async (tx, actor) => {
        const row = await tx.feeStructure.create({
          data: {
            program: source.program,
            curriculumVersion: source.curriculumVersion,
            yearLevel: source.yearLevel,
            academicYear: ay,
            tuitionPerUnit: (tuitionPerUnit !== undefined ? dec(String(tuitionPerUnit)) : source.tuitionPerUnit) as never,
            currency: source.currency,
            effectiveFrom: new Date(),
            createdById: actor.id,
            feeItems: { create: source.feeItems.map((f) => ({ code: f.code, name: f.name, amount: f.amount as never, category: f.category, mandatory: f.mandatory, perUnit: f.perUnit, refundable: f.refundable, appliesToYearLevel: f.appliesToYearLevel })) },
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

// ---------- Discounts ----------

export async function applyDiscount(
  studentId: string,
  discountId: string,
  termId?: string,
  verifiedDocBlobUrl?: string,
): Promise<ActionResult<{ id: string; status: string }>> {
  try {
    const actor = await requireRole("FINANCE", "REGISTRAR", "ADMIN");
    const discount = await prisma.discount.findUniqueOrThrow({ where: { id: discountId } });
    const status = discount.requiresApproval ? "PENDING" : "APPROVED";
    const result = await withAudit(
      { action: "discount.apply", entityType: "StudentDiscount", roles: ["FINANCE", "REGISTRAR", "ADMIN"] },
      async (tx) => {
        const row = await tx.studentDiscount.create({
          data: {
            studentId,
            discountId,
            termId: termId ?? null,
            status,
            verifiedDocBlobUrl: verifiedDocBlobUrl ?? null,
            ...(status === "APPROVED" ? { approvedById: actor.id, approvedAt: new Date() } : {}),
          },
          select: { id: true },
        });
        return { entityId: row.id, value: { id: row.id, status } };
      },
    );
    if (status === "APPROVED" && termId) {
      await recomputeIfExists(actor.id, studentId, termId);
    }
    await notifyStudent(studentId, {
      type: "discount.applied",
      title: "Discount application received",
      body: `${discount.code} discount ${status === "APPROVED" ? "applied" : "submitted for approval"}.`,
      linkUrl: "/my-finances",
    }).catch(() => undefined);
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function approveDiscount(studentDiscountId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const before = await prisma.studentDiscount.findUniqueOrThrow({ where: { id: studentDiscountId } });
    await withAudit(
      { action: "discount.approve", entityType: "StudentDiscount", roles: ["FINANCE", "ADMIN"], loadBefore: async () => before },
      async (tx, actor) => {
        await tx.studentDiscount.update({
          where: { id: studentDiscountId },
          data: { status: "APPROVED", approvedById: actor.id, approvedAt: new Date() },
        });
        return { entityId: studentDiscountId, value: { id: studentDiscountId } };
      },
    );
    if (before.termId) {
      const actor = await requireUser();
      await recomputeIfExists(actor.id, before.studentId, before.termId);
    }
    await notifyStudent(before.studentId, {
      type: "discount.approved",
      title: "Discount approved",
      body: "Your discount has been approved and applied to your assessment.",
      linkUrl: "/my-finances",
      email: true,
    }).catch(() => undefined);
    return { ok: true, data: { id: studentDiscountId } };
  } catch (err) {
    return fail(err);
  }
}

export async function rejectDiscount(studentDiscountId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.string().trim().min(1, "A rejection reason is required.").parse(reason);
    const before = await prisma.studentDiscount.findUniqueOrThrow({ where: { id: studentDiscountId } });
    await withAudit(
      { action: "discount.reject", entityType: "StudentDiscount", roles: ["FINANCE", "ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.studentDiscount.update({ where: { id: studentDiscountId }, data: { status: "REJECTED", rejectionReason: parsed } });
        return { entityId: studentDiscountId, value: { id: studentDiscountId } };
      },
    );
    if (before.termId) {
      const actor = await requireUser();
      await recomputeIfExists(actor.id, before.studentId, before.termId);
    }
    await notifyStudent(before.studentId, {
      type: "discount.rejected",
      title: "Discount update",
      body: `Your discount request was rejected: ${parsed}`,
      linkUrl: "/my-finances",
    }).catch(() => undefined);
    return { ok: true, data: { id: studentDiscountId } };
  } catch (err) {
    return fail(err);
  }
}

// ---------- Scholarships & grants ----------

export async function applyScholarship(
  studentId: string,
  scholarshipId: string,
  academicYear: string,
  termId?: string,
  documents?: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("FINANCE", "REGISTRAR", "ADMIN");
    const ay = z.string().trim().min(1).parse(academicYear);
    const result = await withAudit(
      { action: "scholarship.apply", entityType: "ScholarshipGrant", roles: ["FINANCE", "REGISTRAR", "ADMIN"] },
      async (tx) => {
        const row = await tx.scholarshipGrant.create({
          data: {
            studentId,
            scholarshipId,
            termId: termId ?? null,
            academicYear: ay,
            status: "APPLIED",
            requiredDocumentsJson: (documents ?? []) as never,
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

const grantTransitionSchema = z.object({
  status: z.enum(["UNDER_REVIEW", "APPROVED", "DISBURSED", "LIQUIDATED"]),
  disbursedAmount: z.coerce.number().positive().optional(),
  disbursementRef: z.string().trim().optional(),
  liquidationReportUrl: z.string().url().optional(),
  liquidationDueAt: z.coerce.date().optional(),
});

const GRANT_FLOW: Record<string, string[]> = {
  APPLIED: ["UNDER_REVIEW"],
  UNDER_REVIEW: ["APPROVED"],
  APPROVED: ["DISBURSED"],
  DISBURSED: ["LIQUIDATED"],
};

export async function updateGrantStatus(grantId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = grantTransitionSchema.parse(input);
    const grant = await prisma.scholarshipGrant.findUniqueOrThrow({ where: { id: grantId }, include: { scholarship: true } });
    const allowed = GRANT_FLOW[grant.status] ?? [];
    if (!allowed.includes(data.status)) {
      return { ok: false, error: { code: "INVALID_TRANSITION", status: 409, message: `Cannot move grant from ${grant.status} to ${data.status}.` } };
    }
    if (data.status === "DISBURSED" && (data.disbursedAmount === undefined || !data.disbursementRef)) {
      return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: "Disbursement requires disbursedAmount and disbursementRef." } };
    }
    if (data.status === "LIQUIDATED" && !data.liquidationReportUrl) {
      return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: "Liquidation requires a liquidation report URL." } };
    }
    const before = grant;
    await withAudit(
      { action: "grant.status.transition", entityType: "ScholarshipGrant", roles: ["FINANCE", "ADMIN"], loadBefore: async () => before },
      async (tx, actor) => {
        await tx.scholarshipGrant.update({
          where: { id: grantId },
          data: {
            status: data.status,
            ...(data.status === "APPROVED" ? { approvedById: actor.id, approvedAt: new Date(), liquidationDueAt: data.liquidationDueAt ?? null } : {}),
            ...(data.status === "DISBURSED" ? { disbursedAt: new Date(), disbursedAmount: dec(String(data.disbursedAmount)) as never, disbursementRef: data.disbursementRef } : {}),
            ...(data.status === "LIQUIDATED" ? { liquidatedAt: new Date() } : {}),
          },
        });
        return { entityId: grantId, value: { id: grantId, status: data.status } };
      },
    );
    const actor = await requireUser();
    if (data.status === "APPROVED" && grant.termId && grant.studentId) {
      await recomputeIfExists(actor.id, grant.studentId, grant.termId);
    }
    const notifType = data.status === "DISBURSED" ? "grant.disbursed" : data.status === "LIQUIDATED" ? "grant.liquidated" : data.status === "APPROVED" ? "scholarship.approved" : null;
    if (notifType && grant.studentId) {
      await notifyStudent(grant.studentId, {
        type: notifType,
        title: `Grant ${data.status.toLowerCase()}`,
        body: `${grant.scholarship.code} grant is now ${data.status.toLowerCase()}.`,
        linkUrl: "/my-finances",
        email: true,
      }).catch(() => undefined);
    }
    return { ok: true, data: { id: grantId } };
  } catch (err) {
    return fail(err);
  }
}

export async function cancelGrant(grantId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN");
    const parsed = z.string().trim().min(1, "A cancellation reason is required.").parse(reason);
    const before = await prisma.scholarshipGrant.findUniqueOrThrow({ where: { id: grantId } });
    if (before.status === "DISBURSED" || before.status === "LIQUIDATED") {
      return { ok: false, error: { code: "INVALID_TRANSITION", status: 409, message: "Disbursed grants cannot be cancelled." } };
    }
    await withAudit(
      { action: "grant.cancel", entityType: "ScholarshipGrant", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.scholarshipGrant.update({ where: { id: grantId }, data: { status: "CANCELLED", rejectionReason: parsed } });
        return { entityId: grantId, value: { id: grantId } };
      },
    );
    return { ok: true, data: { id: grantId } };
  } catch (err) {
    return fail(err);
  }
}

export async function getStudentFinances(studentId: string): Promise<ActionResult<Record<string, unknown>>> {
  try {
    const actor = await requireUser();
    if (actor.role === "STUDENT") {
      const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
      if (!me?.linkedStudentId || me.linkedStudentId !== studentId) {
        throw new ForbiddenError("Students may view only their own finances.");
      }
    } else if (actor.role !== "FINANCE" && actor.role !== "ADMIN" && actor.role !== "REGISTRAR") {
      throw new ForbiddenError("Forbidden.");
    }
    const [assessments, payments, grants, discounts] = await Promise.all([
      prisma.feeAssessment.findMany({ where: { studentId }, orderBy: { createdAt: "desc" }, include: { term: { select: { code: true, label: true } }, installments: { orderBy: { sequence: "asc" } } } }),
      prisma.payment.findMany({ where: { studentId }, orderBy: { paidAt: "desc" }, take: 200 }),
      prisma.scholarshipGrant.findMany({ where: { studentId }, orderBy: { appliedAt: "desc" }, include: { scholarship: { select: { code: true, name: true, coverageJson: true } } } }),
      prisma.studentDiscount.findMany({ where: { studentId }, include: { discount: { select: { code: true, name: true } } } }),
    ]);
    return {
      ok: true,
      data: JSON.parse(JSON.stringify({ assessments, payments, grants, discounts })) as Record<string, unknown>,
    };
  } catch (err) {
    return fail(err);
  }
}
