"use server";

import { createHash, verify as cryptoVerify } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { publicKeyFromJwk } from "@/lib/signatures/keys";
import { fetchPdfBytes } from "@/lib/signatures/sign";

export interface SignatureVerification {
  valid: boolean;
  signer: string | null;
  signerRole: string | null;
  signedAt: string | null;
  documentHash: string | null;
  recomputedHash: string | null;
  revoked: boolean;
  signatureId: string | null;
  kid: string | null;
}

/** Offline-capable verification: recompute hash of stored PDF bytes, verify Ed25519 against the row's JWK. */
export async function verifyDocumentSignature(signatureId: string): Promise<SignatureVerification> {
  const sig = await prisma.digitalSignature.findUnique({ where: { id: signatureId } });
  if (!sig) {
    return { valid: false, signer: null, signerRole: null, signedAt: null, documentHash: null, recomputedHash: null, revoked: false, signatureId, kid: null };
  }
  const doc = await prisma.generatedDocument.findUnique({ where: { id: sig.documentId }, select: { pdfBlobUrl: true } });
  let recomputedHash: string | null = null;
  let valid = false;
  try {
    if (doc?.pdfBlobUrl) {
      const bytes = await fetchPdfBytes(doc.pdfBlobUrl);
      recomputedHash = createHash("sha256").update(bytes).digest("hex");
      const pub = publicKeyFromJwk(sig.publicKeyJwkJson as never);
      valid =
        recomputedHash === sig.documentHash &&
        cryptoVerify(null, Buffer.from(sig.documentHash, "hex"), pub, Buffer.from(sig.signatureValue, "base64"));
    }
  } catch {
    valid = false;
  }
  const signerUser = sig.signerId !== "gateway" && sig.signerId.length > 8
    ? await prisma.user.findUnique({ where: { id: sig.signerId }, select: { name: true, email: true } }).catch(() => null)
    : null;
  const result: SignatureVerification = {
    valid: valid && !sig.revokedAt,
    signer: signerUser?.name ?? signerUser?.email ?? sig.signerId,
    signerRole: sig.signerRole,
    signedAt: sig.signedAt.toISOString(),
    documentHash: sig.documentHash,
    recomputedHash,
    revoked: Boolean(sig.revokedAt),
    signatureId: sig.id,
    kid: sig.chainAnchor,
  };
  await writeAudit({
    actorId: null,
    action: "signature.verify",
    entityType: "DigitalSignature",
    entityId: sig.id,
    after: { actorKind: "public", valid: result.valid, revoked: result.revoked },
  }).catch(() => undefined);
  return result;
}

/** Latest non-revoked signature for a GeneratedDocument (for /verify-doc display). */
export async function getSignatureForDocument(documentId: string) {
  const sig = await prisma.digitalSignature.findFirst({
    where: { documentId, documentKind: "GENERATED_DOCUMENT" },
    orderBy: { signedAt: "desc" },
  });
  if (!sig) return null;
  return verifyDocumentSignature(sig.id);
}
