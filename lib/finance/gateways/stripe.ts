import "server-only";
import Stripe from "stripe";

/** Stripe gateway adapter. Keyless/no-op friendly: callers check STRIPE_SECRET_KEY. */
export function stripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  return new Stripe(key);
}

export async function createStripePaymentIntent(input: { amount: number; referenceNumber: string; assessmentId: string }): Promise<{ clientSecret?: string; redirectUrl?: string }> {
  const stripe = stripeClient();
  if (!stripe) throw new Error("STRIPE_SECRET_KEY is not configured.");
  const intent = await stripe.paymentIntents.create({
    amount: Math.round(input.amount * 100),
    currency: "php",
    metadata: { referenceNumber: input.referenceNumber, assessmentId: input.assessmentId },
    payment_method_types: ["card", "gcash", "paymaya"],
  });
  return { clientSecret: intent.client_secret ?? undefined };
}

export function verifyStripeSignature(payload: string, signatureHeader: string | null): { event?: Stripe.Event; error?: string } {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const stripe = stripeClient();
  if (!secret || !stripe || !signatureHeader) return { error: "Missing Stripe webhook secret or signature." };
  try {
    const event = stripe.webhooks.constructEvent(payload, signatureHeader, secret);
    return { event };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Invalid Stripe signature." };
  }
}
