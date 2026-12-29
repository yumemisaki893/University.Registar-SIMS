import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * PayMongo adapter (GCash/Maya/cards via redirect checkout).
 * Signature: HMAC-SHA256 over the raw body with PAYMONGO_WEBHOOK_SECRET,
 * compared in constant time against the `paymongo-signature` header
 * (format `t=<ts>,te=<sig>` or a bare hex digest). [MANUAL keys in env]
 */
export async function createPaymongoIntent(input: { amount: number; referenceNumber: string }): Promise<{ redirectUrl?: string }> {
  const key = process.env.PAYMONGO_SECRET_KEY;
  if (!key) throw new Error("PAYMONGO_SECRET_KEY is not configured.");
  const res = await fetch("https://api.paymongo.com/v1/checkout-sessions", {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(key + ":").toString("base64")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      data: {
        attributes: {
          amount: Math.round(input.amount * 100),
          currency: "PHP",
          description: `Assessment payment ${input.referenceNumber}`,
          reference_number: input.referenceNumber,
          payment_method_types: ["gcash", "maya", "card"],
        },
      },
    }),
  });
  if (!res.ok) throw new Error(`PayMongo checkout failed (${res.status}).`);
  const data = (await res.json()) as { data?: { attributes?: { checkout_url?: string } } };
  return { redirectUrl: data.data?.attributes?.checkout_url };
}

export function verifyPaymongoSignature(rawBody: string, signatureHeader: string | null): boolean {
  const secret = process.env.PAYMONGO_WEBHOOK_SECRET;
  if (!secret || !signatureHeader) return false;
  const match = signatureHeader.match(/te=([a-f0-9]+)/i);
  const sig = match?.[1] ?? signatureHeader.trim();
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  try {
    const a = Buffer.from(sig, "hex");
    const b = Buffer.from(expected, "hex");
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
