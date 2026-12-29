import "server-only";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { dec } from "@/lib/finance/money";

/**
 * Phase 10 applicant payments (BREAKING Phase 8 change: Payment.studentId is
 * now nullable when applicantId is set — see PHASE10_ADMISSIONS.md rollback).
 * Records an APPLICATION_FEE / RESERVATION_FEE Payment against an Applicant
 * and marks the APPLICATION_FEE_RECEIPT checklist item VERIFIED.
 * Hosted gateway checkout for applicants reuses Phase 8 gateways behind the
 * same reference-number scheme; recording happens here on confirmation
 * (officer-verified or webhook) — applicants never self-record payments.
 */
export async function recordApplicantFeePayment(input: {
  applicantId: string;
  applicationId: string;
  amount: string;
  referenceNumber: string;
  method: "APPLICATION_FEE" | "RESERVATION_FEE";
  gatewayProvider?: string;
  actorId: string | null;
  actorKind: "APPLICANT" | "STAFF";
}): Promise<{ paymentId: string }> {
  const payment = await prisma.$transaction(async (tx) => {
    const row = await tx.payment.create({
      data: {
        applicantId: input.applicantId,
        studentId: null,
        amount: dec(input.amount) as never,
        method: input.method,
        referenceNumber: input.referenceNumber,
        gatewayProvider: input.gatewayProvider ?? null,
        recordedById: input.actorId ?? input.applicantId,
        paidAt: new Date(),
      },
      select: { id: true },
    });
    if (input.method === "APPLICATION_FEE") {
      await tx.applicationDocument.upsert({
        where: { applicationId_documentCode: { applicationId: input.applicationId, documentCode: "APPLICATION_FEE_RECEIPT" } },
        update: { requirementStatus: "VERIFIED", verifiedAt: new Date(), verifiedById: input.actorId },
        create: {
          applicationId: input.applicationId, documentCode: "APPLICATION_FEE_RECEIPT",
          label: "Application Fee Receipt", requirementStatus: "VERIFIED",
          verifiedAt: new Date(), verifiedById: input.actorId, isRequired: true,
        },
      });
    }
    await writeAudit({
      actorId: input.actorId,
      action: "application.document.verify",
      entityType: "Payment",
      entityId: row.id,
      tx,
      after: { applicantId: input.applicantId, applicationId: input.applicationId, method: input.method, actorKind: input.actorKind },
    }).catch(() => undefined);
    return row;
  });
  return { paymentId: payment.id };
}
