import { createHash, randomUUID, sign as cryptoSign } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { getActiveSigningKey } from "@/lib/signatures/keys";
import { decryptSecret } from "@/lib/enterprise/crypto";
import { requireUser } from "@/lib/auth/guards";

export function payloadDigest(payload: unknown): string {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

/** Detached Ed25519 signature over the canonical payload digest (JWS-equivalent for federation). */
function signDigest(digestHex: string): string {
  const key = getActiveSigningKey();
  return cryptoSign(null, Buffer.from(digestHex, "hex"), key.privateKey).toString("base64");
}

async function currentActorId(): Promise<string | null> {
  try {
    const actor = await requireUser();
    return actor.id;
  } catch {
    return null;
  }
}

type TxResult = { ok: boolean; status: string; data?: Record<string, unknown>; error?: string; configured: boolean };

async function runFederationCall(
  partnerCode: string,
  transactionType: string,
  subjectReference: string,
  payload: Record<string, unknown>,
): Promise<TxResult> {
  const partner = await prisma.federationPartner.findUnique({ where: { code: partnerCode } }).catch(() => null);
  const startedAt = Date.now();
  const requestId = randomUUID();
  const digest = payloadDigest(payload);
  if (!partner) {
    return { ok: false, status: "FAILURE", error: `Federation partner ${partnerCode} not found.`, configured: false };
  }
  const tx = await prisma.federationTransaction.create({
    data: {
      partnerId: partner.id, direction: "OUTBOUND", transactionType, subjectReference,
      requestId, payloadDigest: digest, status: "PENDING", signedByUs: true,
    },
    select: { id: true },
  });
  const finish = async (status: "SUCCESS" | "FAILURE" | "REJECTED", error?: string, responseDigest?: string, verifiedPartnerSig = false) => {
    await prisma.federationTransaction.update({
      where: { id: tx.id },
      data: { status, errorMessage: error ?? null, responseDigest: responseDigest ?? null, completedAt: new Date(), durationMs: Date.now() - startedAt, verifiedPartnerSig },
    }).catch(() => undefined);
    const actorId = await currentActorId();
    await writeAudit({
      actorId, action: status === "SUCCESS" ? "federation.transaction.sent" : "federation.transaction.failed",
      entityType: "FederationTransaction", entityId: tx.id,
      after: { partnerCode, transactionType, status, requestId },
    }).catch(() => undefined);
  };
  if (!partner.verificationUrl || !partner.oauthClientId) {
    await finish("FAILURE", "Partner endpoint/credentials not configured (no fabricated endpoint).");
    return { ok: false, status: "FAILURE", error: "Partner endpoint not configured.", configured: false };
  }
  try {
    const secret = decryptSecret(partner.oauthClientSecretEncrypted) ?? "";
    const signature = signDigest(digest);
    const res = await fetch(partner.verificationUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Federation-Signature": signature,
        "X-Federation-Request-Id": requestId,
        ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
        ...(partner.oauthClientId ? { "X-OAuth-Client-Id": partner.oauthClientId } : {}),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    const text = await res.text().catch(() => "");
    const respDigest = payloadDigest(text);
    if (!res.ok) {
      await finish("REJECTED", `HTTP ${res.status}: ${text.slice(0, 200)}`, respDigest);
      return { ok: false, status: "REJECTED", error: `HTTP ${res.status}`, configured: true };
    }
    let data: Record<string, unknown> = {};
    try { data = JSON.parse(text) as Record<string, unknown>; } catch { data = { raw: text.slice(0, 500) }; }
    const partnerSig = res.headers.get("x-federation-signature");
    await finish("SUCCESS", undefined, respDigest, Boolean(partnerSig));
    return { ok: true, status: "SUCCESS", data, configured: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "fetch failed";
    await finish("FAILURE", message);
    return { ok: false, status: "FAILURE", error: message, configured: true };
  }
}

export async function verifyLrnWithDepEd(lrn: string): Promise<TxResult & { valid: boolean; exists: boolean }> {
  const r = await runFederationCall("DEPED", "lrn.verify", lrn, { lrn });
  return { ...r, valid: Boolean(r.data?.valid), exists: Boolean(r.data?.exists) };
}

export async function verifyCredentialWithPartner(credentialId: string, partnerCode: string): Promise<TxResult> {
  return runFederationCall(partnerCode, "credential.verify", credentialId, { credentialId });
}

export async function notifyTransferCredit(partnerCode: string, studentId: string, credits: unknown): Promise<TxResult> {
  return runFederationCall(partnerCode, "transfer-credit.notify", studentId, { studentId, credits });
}

export async function lookupStudentAtPartner(partnerCode: string, studentNumber: string): Promise<TxResult> {
  return runFederationCall(partnerCode, "student.lookup", studentNumber, { studentNumber });
}
