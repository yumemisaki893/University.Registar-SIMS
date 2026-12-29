"use server";

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { put } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { writeAudit } from "@/lib/audit/log";
import { formatCurrency } from "@/lib/finance/money";

/**
 * Receipts & statements are generated DIRECTLY with pdf-lib (no PSD pipeline):
 * decision documented in PHASE8_FINANCE.md — receipts are tabular text, and the
 * Phase 6 PSD path remains for diplomas/transcripts only.
 */
export type ReceiptResult =
  | { ok: true; data: { receiptBlobUrl: string } }
  | { ok: false; error: { code: string; status: number; message: string } };

const INSTITUTION = () => process.env.NEXT_PUBLIC_INSTITUTION_NAME ?? "University Registrar";

async function buildTextPdf(lines: string[], title: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let y = 800;
  lines.forEach((line, i) => {
    const isTitle = i === 0;
    page.drawText(line, { x: 50, y, size: isTitle ? 16 : 11, font: isTitle ? bold : font, color: rgb(0.1, 0.1, 0.1) });
    y -= isTitle ? 28 : 18;
  });
  void title;
  return doc.save();
}

export async function generateReceipt(paymentId: string): Promise<ReceiptResult> {
  try {
    const actor = await requireUser();
    const payment = await prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: { student: true, assessment: { include: { term: true } } },
    });
    if (actor.role === "STUDENT") {
      const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
      if (!me?.linkedStudentId || me.linkedStudentId !== payment.studentId) throw new ForbiddenError("Students may view only their own receipts.");
    } else if (actor.role !== "FINANCE" && actor.role !== "ADMIN" && actor.role !== "REGISTRAR") {
      throw new ForbiddenError("Forbidden.");
    }
    const pdf = await buildTextPdf([
      INSTITUTION(),
      "Official Receipt",
      `OR Number: ${payment.referenceNumber}`,
      `Date: ${payment.paidAt.toISOString().slice(0, 19).replace("T", " ")}`,
      payment.student ? `Student: ${payment.student.lastName}, ${payment.student.firstName} (${payment.student.studentId})` : "Applicant payment",
      `Program: ${payment.student?.program ?? "—"}`,
      `Method: ${payment.method}`,
      `Amount: ${formatCurrency(payment.amount.toFixed(2))}`,
      payment.assessment ? `Term: ${payment.assessment.term.code} · Balance: ${formatCurrency(payment.assessment.balance.toFixed(2))}` : "",
      "",
      "Thank you for your payment.",
    ], "Official Receipt");
    const blob = await put(`receipts/${payment.id}.pdf`, Buffer.from(pdf), { access: "public", contentType: "application/pdf" });
    await prisma.payment.update({ where: { id: paymentId }, data: { receiptBlobUrl: blob.url } });
    await writeAudit({
      actorId: actor.id,
      action: "receipt.generate",
      entityType: "Payment",
      entityId: paymentId,
      after: { receiptBlobUrl: blob.url },
    });
    return { ok: true, data: { receiptBlobUrl: blob.url } };
  } catch (err) {
    return { ok: false, error: toActionError(err).error };
  }
}

export async function generateStatement(assessmentId: string): Promise<ReceiptResult> {
  try {
    const actor = await requireUser();
    const assessment = await prisma.feeAssessment.findUniqueOrThrow({
      where: { id: assessmentId },
      include: { student: true, term: true, payments: { where: { voidedAt: null }, orderBy: { paidAt: "asc" } } },
    });
    if (actor.role === "STUDENT") {
      const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
      if (!me?.linkedStudentId || me.linkedStudentId !== assessment.studentId) throw new ForbiddenError("Students may view only their own statements.");
    } else if (actor.role !== "FINANCE" && actor.role !== "ADMIN" && actor.role !== "REGISTRAR") {
      throw new ForbiddenError("Forbidden.");
    }
    const linesArr = (assessment.lineItemsJson as { label?: string; amount?: string }[] | null) ?? [];
    const pdf = await buildTextPdf([
      INSTITUTION(),
      "Statement of Account",
      `Student: ${assessment.student.lastName}, ${assessment.student.firstName} (${assessment.student.studentId})`,
      `Term: ${assessment.term.label}`,
      "",
      `Tuition: ${formatCurrency(assessment.tuitionAmount.toFixed(2))}`,
      `Fees: ${formatCurrency(assessment.feesAmount.toFixed(2))}`,
      `Discounts: -${formatCurrency(assessment.discountAmount.toFixed(2))}`,
      `Scholarships: -${formatCurrency(assessment.scholarshipAmount.toFixed(2))}`,
      `Total assessed: ${formatCurrency(assessment.totalAssessed.toFixed(2))}`,
      `Paid: ${formatCurrency(assessment.amountPaid.toFixed(2))}`,
      `Balance: ${formatCurrency(assessment.balance.toFixed(2))}`,
      "",
      ...linesArr.map((l) => `${l.label ?? ""}: ${l.amount ?? ""}`),
      "",
      "Payments:",
      ...assessment.payments.map((p) => `${p.paidAt.toISOString().slice(0, 10)} ${p.referenceNumber} ${formatCurrency(p.amount.toFixed(2))}`),
    ], "Statement of Account");
    const blob = await put(`statements/${assessment.id}.pdf`, Buffer.from(pdf), { access: "public", contentType: "application/pdf" });
    await writeAudit({
      actorId: actor.id,
      action: "statement.generate",
      entityType: "FeeAssessment",
      entityId: assessmentId,
      after: { statementBlobUrl: blob.url },
    });
    return { ok: true, data: { receiptBlobUrl: blob.url } };
  } catch (err) {
    return { ok: false, error: toActionError(err).error };
  }
}
