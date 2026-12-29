"use server";

import { z } from "zod";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { notifyStudent } from "@/lib/notifications/send";
import { dec } from "@/lib/finance/money";
import { evaluateFinancialHolds } from "@/lib/finance/holds";
import type { Prisma } from "@/generated/prisma/client";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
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

const recordSchema = z.object({
  studentId: z.string().min(1),
  assessmentId: z.string().optional(),
  amount: z.coerce.number().positive(),
  method: z.enum(["CASH", "CHECK", "BANK_TRANSFER", "GCASH", "MAYA", "CREDIT_CARD", "DEBIT_CARD", "ONLINE_GATEWAY", "SCHOLARSHIP_CREDIT", "OTHER"]),
  referenceNumber: z.string().trim().min(1),
  paidAt: z.coerce.date().optional(),
  notes: z.string().optional(),
  gatewayProvider: z.string().optional(),
  gatewayPayloadJson: z.unknown().optional(),
});

export interface RecordPaymentInput {
  studentId: string;
  assessmentId?: string;
  amount: number | string;
  method: string;
  referenceNumber: string;
  paidAt?: Date | string;
  notes?: string;
  gatewayProvider?: string;
  gatewayPayloadJson?: unknown;
  recordedById: string;
}

/**
 * Core payment recording with optimistic-concurrency guard on the assessment
 * row (conditional update on amountPaid; retries on contention so parallel
 * cashiers cannot lose updates). Idempotent callers must supply unique refs.
 */
export async function recordPaymentCore(input: RecordPaymentInput): Promise<{ paymentId: string; overpayment: boolean }> {
  const amount = dec(String(input.amount));
  if (amount.lte(0)) throw new Error("Payment amount must be positive.");

  let assessmentId = input.assessmentId ?? null;
  if (!assessmentId) {
    const oldest = await prisma.feeAssessment.findFirst({
      where: { studentId: input.studentId, balance: { gt: 0 }, status: { not: "CANCELLED" } },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    assessmentId = oldest?.id ?? null;
  }

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const result = await prisma.$transaction(async (tx) => {
        let assessment = assessmentId
          ? await tx.feeAssessment.findUniqueOrThrow({ where: { id: assessmentId } })
          : null;
        const outstanding = assessment ? assessment.balance : dec(0);
        const overpayment = amount.gt(outstanding.plus(1000)); // > ₱1,000 over → flag/reject below
        if (assessment && overpayment) {
          throw new Error(`Payment exceeds outstanding balance by more than ₱1,000 (balance ${outstanding.toFixed(2)}).`);
        }
        const flagged = assessment ? amount.gt(outstanding) : false;

        const payment = await tx.payment.create({
          data: {
            studentId: input.studentId,
            assessmentId: assessment?.id ?? null,
            amount: amount.toFixed(2) as never,
            method: input.method as never,
            referenceNumber: input.referenceNumber,
            gatewayProvider: input.gatewayProvider ?? null,
            gatewayPayloadJson: (input.gatewayPayloadJson ?? null) as never,
            paidAt: input.paidAt ? new Date(input.paidAt) : new Date(),
            recordedById: input.recordedById,
            notes: input.notes ?? null,
          },
          select: { id: true },
        });

        if (assessment) {
          const conditional = await tx.feeAssessment.updateMany({
            where: { id: assessment.id, amountPaid: assessment.amountPaid },
            data: {
              amountPaid: assessment.amountPaid.plus(amount).toFixed(2) as never,
              balance: assessment.balance.minus(amount).toFixed(2) as never,
              status: assessment.balance.minus(amount).lte(0) ? "FULLY_PAID" : "PARTIALLY_PAID",
            },
          });
          if (conditional.count === 0) {
            const e = new Error("CONCURRENT_UPDATE");
            (e as Error & { retryable?: boolean }).retryable = true;
            throw e;
          }
          // Phase 12 consolidation sync: fully-paid assessment settles consolidated
          // library fines + dorm billings (idempotent status transitions).
          if (assessment.balance.minus(amount).lte(0)) {
            await tx.libraryFine.updateMany({
              where: { consolidatedAssessmentId: assessment.id, status: "UNPAID" },
              data: { status: "PAID", paidAt: new Date(), paymentReference: input.referenceNumber },
            }).catch(() => undefined);
            await tx.dormitoryBilling.updateMany({
              where: { assessmentId: assessment.id, status: "PENDING" },
              data: { status: "PAID", paidAt: new Date(), paymentReference: input.referenceNumber },
            }).catch(() => undefined);
          }
          // Allocate to installments oldest-first.
          let remaining = amount;
          const installments = await tx.installment.findMany({
            where: { assessmentId: assessment.id, status: { in: ["PENDING", "PARTIALLY_PAID", "OVERDUE"] } },
            orderBy: { sequence: "asc" },
          });
          for (const inst of installments) {
            if (remaining.lte(0)) break;
            const dueLeft = inst.amountDue.minus(inst.amountPaid);
            const applied = remaining.gt(dueLeft) ? dueLeft : remaining;
            const newPaid = inst.amountPaid.plus(applied);
            const done = newPaid.gte(inst.amountDue);
            await tx.installment.update({
              where: { id: inst.id },
              data: {
                amountPaid: newPaid.toFixed(2) as never,
                status: done ? "PAID" : "PARTIALLY_PAID",
                paidAt: done ? new Date() : inst.paidAt,
              },
            });
            remaining = remaining.minus(applied);
          }
          assessment = await tx.feeAssessment.findUniqueOrThrow({ where: { id: assessment.id } });
        }

        const { writeAudit } = await import("@/lib/audit/log");
        await writeAudit({
          // Gateway recordings have no User row — FK-safe null + actorKind in after.
          actorId: input.gatewayProvider ? null : input.recordedById,
          action: "payment.record",
          entityType: "Payment",
          entityId: payment.id,
          after: {
            ...(input.gatewayProvider ? { actorKind: "gateway", gateway: input.gatewayProvider } : {}),
            amount: amount.toFixed(2),
            referenceNumber: input.referenceNumber,
            method: input.method,
            ...(assessment ? { assessmentId: assessment.id, balance: assessment.balance.toFixed(2), status: assessment.status } : {}),
            ...(flagged ? { overpayment: true } : {}),
          },
          tx,
        });

        return { paymentId: payment.id, overpayment: flagged, assessmentId: assessment?.id ?? null, fullyPaid: assessment?.status === "FULLY_PAID" };
      });

      if (result.assessmentId) invalidateFinance();
      if (result.fullyPaid) {
        await notifyStudent(input.studentId, {
          type: "payment.recorded",
          title: "Payment received — account fully paid",
          body: `Thank you. Reference ${input.referenceNumber}.`,
          linkUrl: "/my-finances",
          email: true,
        }).catch(() => undefined);
        // Re-evaluate holds: clears BALANCE_THRESHOLD holds automatically.
        await evaluateFinancialHolds(input.studentId).catch(() => undefined);
      } else {
        await notifyStudent(input.studentId, {
          type: "payment.recorded",
          title: "Payment recorded",
          body: `₱${amount.toFixed(2)} via ${input.method} (ref ${input.referenceNumber}).`,
          linkUrl: "/my-finances",
        }).catch(() => undefined);
      }
      return { paymentId: result.paymentId, overpayment: result.overpayment };
    } catch (err) {
      lastError = err;
      const retryable = (err as Error & { retryable?: boolean })?.retryable || String(err).includes("CONCURRENT_UPDATE");
      // Unique reference (webhook redelivery) → idempotent success.
      if (String((err as Error)?.message ?? err).includes("Unique constraint")) {
        const existing = await prisma.payment.findUnique({ where: { referenceNumber: input.referenceNumber } });
        if (existing) return { paymentId: existing.id, overpayment: false };
      }
      if (!retryable || attempt === 3) throw err;
    }
  }
  throw lastError ?? new Error("Payment failed after retries.");
}

export async function recordPayment(input: unknown): Promise<ActionResult<{ paymentId: string; overpayment: boolean }>> {
  try {
    const actor = await requireRole("FINANCE", "ADMIN", "REGISTRAR");
    const data = recordSchema.parse(input);
    const result = await recordPaymentCore({ ...data, recordedById: actor.id });
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function voidPayment(paymentId: string, reason: string): Promise<ActionResult<{ id: string; reversalId: string }>> {
  try {
    await requireRole("ADMIN");
    const parsedReason = z.string().trim().min(1, "A void reason is required.").parse(reason);
    const original = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (original.voidedAt) throw new Error("Payment already voided.");
    const result = await withAudit<{ id: string; reversalId: string }>(
      { action: "payment.void", entityType: "Payment", roles: ["ADMIN"], loadBefore: async () => original },
      async (tx, actor) => {
        const reversal = await tx.payment.create({
          data: {
            studentId: original.studentId,
            assessmentId: original.assessmentId,
            amount: original.amount.negated().toFixed(2) as never,
            method: "OTHER",
            referenceNumber: `REVERSAL-${original.referenceNumber}`.slice(0, 191),
            paidAt: original.paidAt,
            recordedById: actor.id,
            notes: `Reversal of ${original.referenceNumber}: ${parsedReason}`,
          },
          select: { id: true },
        });
        await tx.payment.update({
          where: { id: paymentId },
          data: { voidedAt: new Date(), voidedById: actor.id, voidReason: parsedReason },
        });
        if (original.assessmentId) {
          const assessment = await tx.feeAssessment.findUniqueOrThrow({ where: { id: original.assessmentId } });
          const newPaid = assessment.amountPaid.minus(original.amount);
          const newBalance = assessment.totalAssessed.minus(newPaid);
          await tx.feeAssessment.update({
            where: { id: assessment.id },
            data: {
              amountPaid: newPaid.toFixed(2) as never,
              balance: newBalance.toFixed(2) as never,
              status: newPaid.lte(0) ? "ASSESSED" : "PARTIALLY_PAID",
            },
          });
          // De-allocate installments newest-first.
          let remaining = original.amount;
          const installments = await tx.installment.findMany({
            where: { assessmentId: assessment.id, amountPaid: { gt: 0 } },
            orderBy: { sequence: "desc" },
          });
          for (const inst of installments) {
            if (remaining.lte(0)) break;
            const applied = remaining.gt(inst.amountPaid) ? inst.amountPaid : remaining;
            const newInstPaid = inst.amountPaid.minus(applied);
            await tx.installment.update({
              where: { id: inst.id },
              data: {
                amountPaid: newInstPaid.toFixed(2) as never,
                status: newInstPaid.lte(0) ? "PENDING" : "PARTIALLY_PAID",
                paidAt: newInstPaid.lte(0) ? null : inst.paidAt,
              },
            });
            remaining = remaining.minus(applied);
          }
        }
        return { entityId: paymentId, value: { id: paymentId, reversalId: reversal.id } };
      },
    );
    invalidateFinance();
    if (original.studentId) await notifyStudent(original.studentId, {
      type: "payment.voided",
      title: "Payment voided",
      body: `Payment ${original.referenceNumber} was voided: ${parsedReason}. Please arrange payment again.`,
      linkUrl: "/my-finances",
      email: true,
    }).catch(() => undefined);
    // A void may re-trigger threshold holds.
    if (original.studentId) await evaluateFinancialHolds(original.studentId).catch(() => undefined);
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

// ---------- Gateway intents ----------

export async function createPaymentIntent(
  assessmentId: string,
  amount: number,
  method: string,
): Promise<ActionResult<{ redirectUrl?: string; clientSecret?: string; referenceNumber: string }>> {
  try {
    const actor = await requireUser();
    const assessment = await prisma.feeAssessment.findUniqueOrThrow({ where: { id: assessmentId } });
    if (actor.role === "STUDENT") {
      const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
      if (!me?.linkedStudentId || me.linkedStudentId !== assessment.studentId) {
        throw new ForbiddenError("Students may pay only their own assessments.");
      }
    } else if (actor.role !== "FINANCE" && actor.role !== "ADMIN" && actor.role !== "REGISTRAR") {
      throw new ForbiddenError("Forbidden.");
    }
    const parsed = z.object({ amount: z.coerce.number().positive(), method: z.string().min(1) }).parse({ amount, method });
    const referenceNumber = `GW-${Date.now()}-${assessmentId.slice(0, 6)}`;
    const gateway = process.env.PAYMENT_GATEWAY;
    let redirectUrl: string | undefined;
    let clientSecret: string | undefined;
    if (gateway === "stripe") {
      const { createStripePaymentIntent } = await import("@/lib/finance/gateways/stripe");
      const intent = await createStripePaymentIntent({ amount: parsed.amount, referenceNumber, assessmentId });
      redirectUrl = intent.redirectUrl;
      clientSecret = intent.clientSecret;
    } else if (gateway === "paymongo") {
      const { createPaymongoIntent } = await import("@/lib/finance/gateways/paymongo");
      const intent = await createPaymongoIntent({ amount: parsed.amount, referenceNumber });
      redirectUrl = intent.redirectUrl;
    } else {
      throw new Error("No payment gateway configured (set PAYMENT_GATEWAY=stripe|paymongo).");
    }
    const { writeAudit } = await import("@/lib/audit/log");
    await writeAudit({
      actorId: actor.id,
      action: "payment.intent.create",
      entityType: "Payment",
      after: { assessmentId, amount: parsed.amount, referenceNumber, gateway },
    }).catch(() => undefined);
    return { ok: true, data: { redirectUrl, clientSecret, referenceNumber } };
  } catch (err) {
    return fail(err);
  }
}
