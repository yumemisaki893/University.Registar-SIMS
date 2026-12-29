import "server-only";
import { z } from "zod";

/**
 * Fail-fast environment validation. Imported by server entries that need config
 * (lib/prisma.ts, cron routes, blob upload route).
 * Production requires DATABASE_URL, AUTH_SECRET (or NEXTAUTH_SECRET),
 * BLOB_READ_WRITE_TOKEN and CRON_SECRET. In development only DATABASE_URL is
 * hard-required so local work (and `prisma generate`) keeps functioning.
 */
const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  DIRECT_URL: z.string().optional(),
  AUTH_SECRET: z.string().optional(),
  NEXTAUTH_SECRET: z.string().optional(),
  BLOB_READ_WRITE_TOKEN: z.string().optional(),
  CRON_SECRET: z.string().optional(),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

let cached: z.infer<typeof envSchema> | null = null;

export function getEnv() {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Invalid environment: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
  }
  const env = parsed.data;
  if (env.NODE_ENV === "production") {
    const missing: string[] = [];
    if (!env.AUTH_SECRET && !env.NEXTAUTH_SECRET) missing.push("AUTH_SECRET");
    if (!env.BLOB_READ_WRITE_TOKEN) missing.push("BLOB_READ_WRITE_TOKEN");
    if (!env.CRON_SECRET) missing.push("CRON_SECRET");
    if (missing.length > 0) {
      throw new Error(`Missing required production env vars: ${missing.join(", ")}`);
    }
  }
  cached = env;
  return env;
}

/** Non-throwing variant for health checks / build-time probes. */
export function envStatus() {
  try {
    getEnv();
    return { ok: true as const };
  } catch (err) {
    return { ok: false as const, message: err instanceof Error ? err.message : "invalid env" };
  }
}
