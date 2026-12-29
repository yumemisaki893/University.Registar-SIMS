import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyStripeSignature, stripeClient } from "@/lib/finance/gateways/stripe";
import { verifyPaymongoSignature } from "@/lib/finance/gateways/paymongo";
import { recordPaymentCore } from "@/lib/finance/payments";
import { writeAudit } from "@/lib/audit/log";
import { checkRateLimit } from "@/lib/rate-limit";
import { logger } from "@/lib/log";

/**
 * Payment-gateway webhook. Sole exception to the Server-Action rule:
 * signature verification happens here BEFORE any DB touch; invalid or
 * unsigned deliveries get 403. Idempotent on referenceNumber.
 * Payload adaptation per gateway:
 *  - stripe: payment_intent.succeeded → metadata.referenceNumber/assessmentId, amount_received/100
 *  - paymongo: checkout_session.payment.paid → data.attributes.reference_number / metadata, amount/100
 */
export async function POST(request: Request, { params }: { params: Promise<{ gateway: string }> }) {
  const { gateway } = await params;
  const rate = await checkRateLimit(`webhook:${gateway}`, "admin");
  if (!rate.ok) {
    return NextResponse.json({ error: "Too many webhook attempts" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } });
  }
  const raw = await request.text();
  let parsed: { referenceNumber?: string; assessmentId?: string; studentId?: string; amount?: number; method?: string } | null = null;

  if (gateway === "stripe") {
    const { event, error } = verifyStripeSignature(raw, request.headers.get("stripe-signature"));
    if (error || !event) return NextResponse.json({ error: error ?? "Invalid signature" }, { status: 403 });
    if (event.type !== "payment_intent.succeeded") return NextResponse.json({ ok: true, ignored: event.type });
    const intent = event.data.object as { metadata?: Record<string, string>; amount_received?: number };
    parsed = {
      referenceNumber: intent.metadata?.referenceNumber,
      assessmentId: intent.metadata?.assessmentId,
      amount: (intent.amount_received ?? 0) / 100,
      method: "ONLINE_GATEWAY",
    };
    void stripeClient;
  } else if (gateway === "paymongo") {
    if (!verifyPaymongoSignature(raw, request.headers.get("paymongo-signature"))) {
      return NextResponse.json({ error: "Invalid signature" }, { status: 403 });
    }
    try {
      const body = JSON.parse(raw) as { data?: { attributes?: { reference_number?: string; metadata?: Record<string, string>; amount?: number; type?: string } } };
      const attrs = body.data?.attributes ?? {};
      parsed = {
        referenceNumber: attrs.reference_number ?? attrs.metadata?.referenceNumber,
        assessmentId: attrs.metadata?.assessmentId,
        studentId: attrs.metadata?.studentId,
        amount: (attrs.amount ?? 0) / 100,
        method: "ONLINE_GATEWAY",
      };
    } catch {
      return NextResponse.json({ error: "Unparseable payload" }, { status: 400 });
    }
  } else {
    return NextResponse.json({ error: "Unknown gateway" }, { status: 404 });
  }

  if (!parsed?.referenceNumber || !parsed.amount || parsed.amount <= 0) {
    return NextResponse.json({ error: "Payload missing referenceNumber/amount" }, { status: 400 });
  }

  try {
    // Idempotency: unique referenceNumber (recordPaymentCore also dedupes).
    const existing = await prisma.payment.findUnique({ where: { referenceNumber: parsed.referenceNumber } });
    if (existing) return NextResponse.json({ ok: true, duplicate: true, paymentId: existing.id });

    let studentId = parsed.studentId;
    const assessmentId = parsed.assessmentId;
    if (!studentId && assessmentId) {
      const a = await prisma.feeAssessment.findUnique({ where: { id: assessmentId }, select: { studentId: true } });
      studentId = a?.studentId;
    }
    if (!studentId) return NextResponse.json({ error: "Cannot resolve student" }, { status: 400 });

    const result = await recordPaymentCore({
      studentId,
      assessmentId,
      amount: parsed.amount,
      method: parsed.method ?? "ONLINE_GATEWAY",
      referenceNumber: parsed.referenceNumber,
      gatewayProvider: gateway,
      gatewayPayloadJson: JSON.parse(raw) as never,
      recordedById: "gateway",
      notes: "recorded via webhook",
    });
    await writeAudit({
      actorId: null,
      action: "payment.gateway.received",
      entityType: "Payment",
      entityId: result.paymentId,
      after: { actorKind: "gateway", gateway, referenceNumber: parsed.referenceNumber },
    }).catch(() => undefined);
    return NextResponse.json({ ok: true, paymentId: result.paymentId });
  } catch (err) {
    logger.error("gateway webhook failed", { action: "payment.gateway.received", gateway, error: String(err) });
    return NextResponse.json({ error: "Recording failed" }, { status: 500 });
  }
}
