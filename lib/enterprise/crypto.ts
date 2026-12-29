import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** AES-256-GCM secret encryption at rest. Key: ENTERPRISE_ENCRYPTION_KEY (32-byte base64/hex) or AUTH_SECRET-derived fallback (dev only). */
function key(): Buffer {
  const raw = process.env.ENTERPRISE_ENCRYPTION_KEY ?? process.env.LMS_ENCRYPTION_KEY;
  if (raw) {
    try {
      const b = Buffer.from(raw, "base64");
      if (b.length === 32) return b;
    } catch { /* fall through */ }
    try {
      const h = Buffer.from(raw, "hex");
      if (h.length === 32) return h;
    } catch { /* fall through */ }
  }
  const seed = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "dev-only-change-me-secret";
  return Buffer.from(seed.padEnd(32, "0").slice(0, 32), "utf8");
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64"), tag.toString("base64"), enc.toString("base64")].join(":");
}

export function decryptSecret(stored: string | null | undefined): string | null {
  if (!stored) return null;
  const parts = stored.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") return stored; // legacy plaintext passthrough (dev seeds)
  try {
    const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(parts[1], "base64"));
    decipher.setAuthTag(Buffer.from(parts[2], "base64"));
    return Buffer.concat([decipher.update(Buffer.from(parts[3], "base64")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
