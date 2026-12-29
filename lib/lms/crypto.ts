import "server-only";
import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";
import { logger } from "@/lib/log";

/**
 * LMS credential encryption at rest (AES-256-GCM).
 * Key from LMS_ENCRYPTION_KEY (base64/hex 32 bytes) — fallback derives from
 * AUTH_SECRET with a warning (dev only; set a real key in production).
 */
function key(): Buffer {
  const raw = process.env.LMS_ENCRYPTION_KEY;
  if (raw) {
    const buf = Buffer.from(raw, raw.length === 64 ? "hex" : "base64");
    if (buf.length === 32) return buf;
    return createHash("sha256").update(raw).digest();
  }
  logger.warn("LMS_ENCRYPTION_KEY unset — deriving from AUTH_SECRET (dev fallback)");
  return createHash("sha256").update(process.env.AUTH_SECRET ?? "dev-lms-fallback").digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString("base64"), tag.toString("base64"), enc.toString("base64")].join(":");
}

export function decryptSecret(stored: string): string {
  const [ivB64, tagB64, dataB64] = stored.split(":");
  if (!ivB64 || !tagB64 || !dataB64) return "";
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]).toString("utf8");
}
