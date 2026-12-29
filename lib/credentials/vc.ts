import "server-only";
import { createPrivateKey, createPublicKey, sign as cryptoSign, verify as cryptoVerify, type KeyObject } from "node:crypto";
import { getActiveSigningKey } from "@/lib/signatures/keys";

/**
 * Credential signing key: CREDENTIALS_SIGNING_KEY (PKCS8-der base64) when set,
 * otherwise the Phase 9 institutional Ed25519 key (single-key simplicity).
 * The VC proof is an Ed25519Signature2020-style proof over JCS-canonicalized
 * (sorted-key) JSON — verifiable offline with the published JWK/DID doc.
 */
export function getCredentialKey(): { kid: string; privateKey: KeyObject; publicJwk: JsonWebKey & { kid: string } } {
  const raw = process.env.CREDENTIALS_SIGNING_KEY;
  if (raw) {
    const privateKey = createPrivateKey({ key: Buffer.from(raw, "base64"), format: "der", type: "pkcs8" });
    const pub = createPublicKey(privateKey).export({ format: "jwk" }) as unknown as JsonWebKey & { kid: string; kty: string; crv: string; x: string };
    const kid = process.env.CREDENTIALS_SIGNING_KID ?? "credentials-1";
    return { kid, privateKey, publicJwk: { ...pub, kid } };
  }
  const k = getActiveSigningKey();
  return { kid: k.kid, privateKey: k.privateKey, publicJwk: k.publicJwk };
}

export function institutionDid(): string {
  const host = (process.env.INSTITUTION_DOMAIN ?? "institution.edu").replace(/^https?:\/\//, "").replace(/\/$/, "");
  return `did:web:${host}`;
}
export function institutionBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? `https://${process.env.INSTITUTION_DOMAIN ?? "institution.edu"}`).replace(/\/$/, "");
}

/** Deterministic JSON (recursively sorted keys) — the signed canonical form. */
export function canonicalize(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalize(v)}`).join(",")}}`;
}

export function signVc(unsigned: Record<string, unknown>): Record<string, unknown> {
  const key = getCredentialKey();
  const proofBase = {
    type: "Ed25519Signature2020",
    created: new Date().toISOString(),
    verificationMethod: `${institutionDid()}#${key.kid}`,
    proofPurpose: "assertionMethod",
  };
  const toSign = Buffer.from(canonicalize({ ...unsigned, proof: proofBase }), "utf8");
  const signature = cryptoSign(null, toSign, key.privateKey);
  return { ...unsigned, proof: { ...proofBase, proofValue: `z${Buffer.from(signature).toString("base64url")}` } };
}

export function verifyVcProof(vc: Record<string, unknown>): { valid: boolean; reason?: string } {
  try {
    const proof = vc.proof as { proofValue?: string; verificationMethod?: string } | undefined;
    if (!proof?.proofValue?.startsWith("z")) return { valid: false, reason: "missing proof" };
    const { proof: _p, ...unsigned } = vc;
    const key = getCredentialKey();
    const expectedMethod = `${institutionDid()}#${key.kid}`;
    if (proof.verificationMethod !== expectedMethod) return { valid: false, reason: "unknown verification method" };
    const sig = Buffer.from(proof.proofValue.slice(1), "base64url");
    const ok = cryptoVerify(null, Buffer.from(canonicalize({ ...unsigned, proof: { type: "Ed25519Signature2020", created: (proof as { created?: string }).created ?? "", verificationMethod: proof.verificationMethod, proofPurpose: "assertionMethod" } }), "utf8"), createPublicKey(key.privateKey), sig);
    return ok ? { valid: true } : { valid: false, reason: "signature mismatch" };
  } catch (err) {
    return { valid: false, reason: err instanceof Error ? err.message : "verification error" };
  }
}

export function setBit(buf: Uint8Array, index: number, value: boolean): void {
  const byte = index >> 3;
  const mask = 1 << (7 - (index & 7));
  if (value) buf[byte] = (buf[byte] ?? 0) | mask;
  else buf[byte] = (buf[byte] ?? 0) & ~mask;
}
function getBit(buf: Uint8Array, index: number): boolean {
  const byte = buf[index >> 3] ?? 0;
  return ((byte >> (7 - (index & 7))) & 1) === 1;
}
export function decodeBitstring(encoded: string): Uint8Array {
  return new Uint8Array(Buffer.from(encoded, "base64url"));
}
export function encodeBitstring(buf: Uint8Array): string {
  return Buffer.from(buf).toString("base64url");
}

