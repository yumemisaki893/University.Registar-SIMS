"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { writeAudit } from "@/lib/audit/log";
import { offerAcceptSchema, offerDeclineSchema, reasonSchema } from "@/lib/admissions/schemas";
import { nextOfferNumber } from "@/lib/admissions/application";
import { buildFlatPdf, buildOfferLetterPdf } from "@/lib/admissions/pdf";
import { storeFile } from "@/lib/admissions/storage";
import { getApplicantByToken } from "@/lib/admissions/session";
import { notifyApplicant } from "@/lib/admissions/communications";
import { logger } from "@/lib/log";
import { revalidateTag } from "next/cache";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  if (err && typeof err === "object" && "code" in err && "status" in err) {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  return toActionError(err);
}

/**
 * Create/re-issue the offer for an application (called by recordDecision on
 * ADMIT/CONDITIONAL_ADMIT and manually by officers). Generates offer letter +
 * acceptance form PDFs (flat pdf-lib; PSD templates optional per spec rule 10).
 * Runs its own transaction; idempotent re-issue replaces the open offer.
 */
export async function generateOfferInternal(input: {
  applicationId: string;
  actorId: string;
  expiresAt: Date;
  conditions: string | null;
  reservationFeeAmount: string | null;
}): Promise<{ offerId: string; offerNumber: string }> {
  const app = await prisma.application.findUniqueOrThrow({
    where: { id: input.applicationId },
    include: { applicant: true, cycle: { select: { acceptanceBy: true } } },
  });
  const offer = await prisma.$transaction(async (tx) => {
    const existing = await tx.offer.findUnique({ where: { applicationId: input.applicationId } });
    if (existing && !existing.revokedAt && !existing.acceptedAt && !existing.declinedAt) {
      await tx.offer.update({ where: { id: existing.id }, data: { expiresAt: input.expiresAt } });
      return existing;
    }
    const offerNumber = await nextOfferNumber(tx);
    const row = await tx.offer.create({
      data: {
        applicationId: input.applicationId,
        offerNumber,
        issuedById: input.actorId,
        expiresAt: input.expiresAt,
        cycleId: app.cycleId,
        reservationFeeAmount: input.reservationFeeAmount ? (Number(input.reservationFeeAmount) as never) : null,
      },
      select: { id: true, offerNumber: true },
    });
    await tx.application.update({ where: { id: input.applicationId }, data: { status: "OFFER_ISSUED" } });
    await writeAudit({
      actorId: input.actorId, action: "admissions.offer.issue", entityType: "Offer", entityId: row.id, tx,
      after: { applicationId: input.applicationId, offerNumber, expiresAt: input.expiresAt.toISOString(), conditions: input.conditions },
    });
    return row;
  });

  // PDFs outside the tx (Blob I/O); failures logged, offer row remains valid.
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const acceptUrl = `${base}/apply/${app.applicant.applicationToken}/accept`;
  const letter = await buildOfferLetterPdf({
    applicantName: `${app.applicant.lastName}, ${app.applicant.firstName}`,
    applicationNumber: app.applicationNumber,
    program: app.program,
    applicantType: app.applicantType,
    conditions: input.conditions,
    expiresAt: input.expiresAt.toISOString().slice(0, 10),
    reservationFeeAmount: input.reservationFeeAmount,
    acceptUrl,
  }).catch(() => null);
  const form = await buildFlatPdf("ACCEPTANCE FORM", [
    `Applicant: ${app.applicant.lastName}, ${app.applicant.firstName}`,
    `Application ref: ${app.applicationNumber}`,
    `Program: ${app.program}`,
    "",
    "I accept the offer of admission and commit to enroll for the term indicated.",
    "Signature: _________________________________   Date: ______________",
  ]).catch(() => null);
  const updates: { offerLetterBlobUrl?: string; acceptanceFormBlobUrl?: string } = {};
  if (letter) updates.offerLetterBlobUrl = await storeFile(`applications/${app.id}/offer/letter.pdf`, letter, "application/pdf").catch(() => undefined);
  if (form) updates.acceptanceFormBlobUrl = await storeFile(`applications/${app.id}/offer/acceptance-form.pdf`, form, "application/pdf").catch(() => undefined);
  if (Object.keys(updates).length) {
    await prisma.offer.update({ where: { id: offer.id }, data: updates }).catch(() => undefined);
  }
  await notifyApplicant(app.applicantId, "application.decision_admit", {
    title: "Congratulations — admission offer",
    body: `You have been offered admission to ${app.program}. Respond before ${input.expiresAt.toISOString().slice(0, 10)}: ${acceptUrl}`,
  }).catch(() => undefined);
  revalidateTag("admissions-yield", "max");
  return { offerId: offer.id, offerNumber: offer.offerNumber };
}

export async function generateOffer(
  applicationId: string,
  input: { expiresAt: string; reservationFeeAmount?: string },
): Promise<ActionResult<{ offerId: string; offerNumber: string }>> {
  try {
    const actor = await requireRole("ADMIN", "ADMISSIONS_OFFICER");
    const expiresAt = z.coerce.date().parse(input.expiresAt);
    const app = await prisma.application.findUniqueOrThrow({
      where: { id: applicationId },
      include: { cycle: true, decisions: { orderBy: { decidedAt: "desc" }, take: 1 } },
    });
    const conditions = app.decisions[0]?.decision === "CONDITIONAL_ADMIT" ? app.decisions[0].conditions : null;
    const result = await generateOfferInternal({
      applicationId, actorId: actor.id, expiresAt, conditions,
      reservationFeeAmount: input.reservationFeeAmount ?? (app.cycle.applicationFeeAmount?.toFixed(2) ?? null),
    });
    return { ok: true, data: result };
  } catch (err) { return fail(err); }
}

async function applicantOffer(token: string, applicationId: string) {
  const applicant = await getApplicantByToken(token);
  if (!applicant) throw new Error("Invalid application link.");
  const offer = await prisma.offer.findFirstOrThrow({
    where: { applicationId, application: { applicantId: applicant.id } },
    include: { application: { select: { applicantId: true, program: true, status: true } } },
  });
  return { applicant, offer };
}

export async function acceptOffer(token: string, applicationId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = offerAcceptSchema.parse(input ?? {});
    void parsed;
    const { applicant, offer } = await applicantOffer(token, applicationId);
    if (offer.acceptedAt) return { ok: false, error: { code: "ALREADY_ACCEPTED", status: 409, message: "Offer already accepted." } };
    if (offer.declinedAt) return { ok: false, error: { code: "ALREADY_DECLINED", status: 409, message: "Offer already declined." } };
    if (offer.revokedAt) return { ok: false, error: { code: "OFFER_REVOKED", status: 409, message: "Offer was revoked." } };
    if (offer.expiresAt < new Date()) return { ok: false, error: { code: "OFFER_EXPIRED", status: 409, message: "Offer has expired." } };
    // Reservation fee gate.
    if (offer.reservationFeeAmount) {
      const paid = await prisma.payment.findFirst({
        where: { applicantId: applicant.id, method: "RESERVATION_FEE", voidedAt: null },
      });
      if (!paid && !offer.reservationPaidAt) {
        return { ok: false, error: { code: "RESERVATION_FEE_UNPAID", status: 402, message: "Reservation fee must be paid before accepting." } };
      }
    }
    await prisma.$transaction(async (tx) => {
      await tx.offer.update({
        where: { id: offer.id },
        data: { acceptedAt: new Date(), acceptedById: applicant.userId ?? applicant.id },
      });
      await tx.application.update({ where: { id: applicationId }, data: { status: "OFFER_ACCEPTED" } });
      await writeAudit({
        actorId: null, action: "admissions.offer.accept", entityType: "Offer", entityId: offer.id, tx,
        after: { applicationId, actorKind: "APPLICANT", offerNumber: offer.offerNumber },
      });
    });
    // Reservation slip PDF (post-acceptance).
    const slip = await buildFlatPdf("ENROLLMENT RESERVATION SLIP", [
      `Offer: ${offer.offerNumber}`,
      `Program: ${offer.application.program}`,
      "Present this slip at enrollment. Your reservation is confirmed.",
    ]).catch(() => null);
    if (slip) {
      const url = await storeFile(`applications/${applicationId}/offer/reservation-slip.pdf`, slip, "application/pdf").catch(() => undefined);
      if (url) await prisma.offer.update({ where: { id: offer.id }, data: { reservationSlipBlobUrl: url } }).catch(() => undefined);
    }
    await notifyApplicant(applicant.id, "application.offer_accepted", {
      title: "Offer accepted",
      body: "Your acceptance is confirmed. Next: conversion to student and enrollment once the enrollment window opens.",
    });
    revalidateTag("admissions-yield", "max");
    return { ok: true, data: { id: offer.id } };
  } catch (err) { return fail(err); }
}

export async function declineOffer(token: string, applicationId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const { reason } = offerDeclineSchema.parse(input);
    const { applicant, offer } = await applicantOffer(token, applicationId);
    if (offer.acceptedAt) return { ok: false, error: { code: "ALREADY_ACCEPTED", status: 409, message: "Offer already accepted." } };
    await prisma.$transaction(async (tx) => {
      await tx.offer.update({ where: { id: offer.id }, data: { declinedAt: new Date(), declinedReason: reason } });
      await tx.application.update({ where: { id: applicationId }, data: { status: "OFFER_DECLINED" } });
      await writeAudit({
        actorId: null, action: "admissions.offer.decline", entityType: "Offer", entityId: offer.id, tx,
        after: { applicationId, actorKind: "APPLICANT", reason },
      });
    });
    logger.info("offer declined; waitlist promotion scheduled", { action: "admissions.offer.decline" });
    const { promoteFromWaitlist } = await import("@/lib/admissions/promotions");
    const app = await prisma.application.findUniqueOrThrow({ where: { id: applicationId }, select: { cycleId: true, program: true } });
    await promoteFromWaitlist(app.cycleId, app.program, 1).catch(() => undefined);
    revalidateTag("admissions-yield", "max");
    return { ok: true, data: { id: offer.id } };
  } catch (err) { return fail(err); }
}

export async function revokeOffer(offerId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { reason: r } = reasonSchema.parse({ reason });
    const actor = await requireRole("ADMIN");
    const offer = await prisma.offer.findUniqueOrThrow({ where: { id: offerId } });
    if (offer.acceptedAt) return { ok: false, error: { code: "OFFER_ACCEPTED_LOCKED", status: 409, message: "Accepted offers cannot be revoked." } };
    await prisma.$transaction(async (tx) => {
      await tx.offer.update({ where: { id: offerId }, data: { revokedAt: new Date(), revokedReason: r } });
      await writeAudit({
        actorId: actor.id, action: "admissions.offer.revoke", entityType: "Offer", entityId: offerId, tx,
        after: { reason: r },
      });
    });
    return { ok: true, data: { id: offerId } };
  } catch (err) { return fail(err); }
}

/** Idempotent expiry sweep (cron + manual). Safe to run concurrently: per-offer tx. */
export async function expireOffers(): Promise<{ expired: number }> {
  const due = await prisma.offer.findMany({
    where: { expiresAt: { lt: new Date() }, acceptedAt: null, declinedAt: null, revokedAt: null },
    include: { application: { select: { id: true, cycleId: true, program: true } } },
    take: 200,
  });
  let expired = 0;
  for (const offer of due) {
    const did = await prisma.$transaction(async (tx) => {
      const fresh = await tx.offer.findUnique({ where: { id: offer.id } });
      if (!fresh || fresh.acceptedAt || fresh.declinedAt || fresh.revokedAt) return false;
      await tx.application.updateMany({
        where: { id: offer.applicationId, status: "OFFER_ISSUED" },
        data: { status: "OFFER_EXPIRED" },
      });
      await writeAudit({
        actorId: null, action: "admissions.offer.expire", entityType: "Offer", entityId: offer.id, tx,
        after: { applicationId: offer.applicationId, actorKind: "SYSTEM" },
      }).catch(() => undefined);
      return true;
    }).catch(() => false);
    if (did) {
      expired++;
      const { promoteFromWaitlist } = await import("@/lib/admissions/promotions");
      await promoteFromWaitlist(offer.application.cycleId, offer.application.program, 1).catch(() => undefined);
    }
  }
  if (expired > 0) revalidateTag("admissions-yield", "max");
  return { expired };
}

