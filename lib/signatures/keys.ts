import "server-only";
import { createPrivateKey, createPublicKey, generateKeyPairSync, type KeyObject } from "node:crypto";

/**
 * Institutional Ed25519 signing keys.
 * Active private key: INSTITUTION_SIGNING_KEY (base64 PKCS#8 DER).
 * Historical keys for rotation: INSTITUTION_SIGNING_KEYS_JSON =
 *   [{ kid, publicJwk, privateKeyB64? }, ...] — verification always uses the
 *   public JWK stored on each DigitalSignature row, so rotation never breaks
 *   old signatures. Without env keys (local dev), an ephemeral keypair is
 *   generated per process and logged — production MUST set the env key.
 */
export interface SigningKey {
  kid: string;
  privateKey: KeyObject;
  publicJwk: JsonWebKey & { kid: string; kty: string; crv: string; x: string };
}

let cached: SigningKey | null = null;

function loadEnvKeys(): SigningKey[] {
  const rawList = process.env.INSTITUTION_SIGNING_KEYS_JSON;
  const keys: SigningKey[] = [];
  if (rawList) {
    try {
      const parsed = JSON.parse(rawList) as { kid: string; privateKeyB64?: string; publicJwk?: JsonWebKey }[];
      for (const entry of parsed) {
        if (!entry.privateKeyB64) continue;
        const privateKey = createPrivateKey({ key: Buffer.from(entry.privateKeyB64, "base64"), format: "der", type: "pkcs8" });
        const pub = createPublicKey(privateKey).export({ format: "jwk" }) as unknown as JsonWebKey & { kid: string; kty: string; crv: string; x: string };
        keys.push({ kid: entry.kid, privateKey, publicJwk: { ...pub, kid: entry.kid } });
      }
    } catch {
      /* fall through to single-key env */
    }
  }
  return keys;
}

export function getActiveSigningKey(): SigningKey {
  if (cached) return cached;
  const envKeys = loadEnvKeys();
  if (envKeys.length > 0) {
    const active = envKeys.find((k) => k.kid === process.env.INSTITUTION_SIGNING_KID) ?? envKeys[0]!;
    cached = active;
    return active;
  }
  const single = process.env.INSTITUTION_SIGNING_KEY;
  if (single) {
    const privateKey = createPrivateKey({ key: Buffer.from(single, "base64"), format: "der", type: "pkcs8" });
    const pub = createPublicKey(privateKey).export({ format: "jwk" }) as unknown as JsonWebKey & { kid: string; kty: string; crv: string; x: string };
    cached = { kid: process.env.INSTITUTION_SIGNING_KID ?? "institution-1", privateKey, publicJwk: { ...pub, kid: process.env.INSTITUTION_SIGNING_KID ?? "institution-1" } };
    return cached;
  }
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const pub = publicKey.export({ format: "jwk" }) as unknown as JsonWebKey & { kid: string; kty: string; crv: string; x: string };
  cached = { kid: "ephemeral-dev", privateKey, publicJwk: { ...pub, kid: "ephemeral-dev" } };
  console.warn("[signatures] INSTITUTION_SIGNING_KEY not set — using ephemeral dev keypair (signatures will not survive restarts).");
  return cached;
}

export function getAllPublicKeys(): SigningKey["publicJwk"][] {
  const keys = loadEnvKeys();
  const active = getActiveSigningKey();
  const out = new Map<string, SigningKey["publicJwk"]>();
  for (const k of keys) out.set(k.kid, k.publicJwk);
  out.set(active.kid, active.publicJwk);
  return [...out.values()];
}

export function publicKeyFromJwk(jwk: JsonWebKey): KeyObject {
  return createPublicKey({ key: jwk as never, format: "jwk" });
}
