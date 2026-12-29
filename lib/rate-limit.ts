import "server-only";

/**
 * Rate limiting tiers: public 10/min, authenticated 60/min, admin 300/min.
 * Backend: Upstash Redis REST when UPSTASH_REDIS_REST_URL/TOKEN are set,
 * otherwise a per-instance in-memory window map.
 * NOTE: the in-memory fallback is per Vercel instance (Fluid Compute may run
 * several) — distributed limits require Upstash. [MANUAL: provision Upstash]
 */
export type RateTier = "public" | "authenticated" | "admin";

export const RATE_TIERS: Record<RateTier, { limit: number; windowMs: number }> = {
  public: { limit: 10, windowMs: 60_000 },
  authenticated: { limit: 60, windowMs: 60_000 },
  admin: { limit: 300, windowMs: 60_000 },
};

export type RateLimitResult = {
  ok: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  backend: "upstash" | "memory";
};

const memory = new Map<string, { count: number; resetAt: number }>();

async function hitUpstash(key: string, windowMs: number): Promise<number | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  try {
    const incr = await fetch(`${url}/incr/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!incr.ok) return null;
    const { result } = (await incr.json()) as { result: number };
    if (result === 1) {
      await fetch(`${url}/pexpire/${encodeURIComponent(key)}/${windowMs}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
    }
    return result;
  } catch {
    return null; // fail open to memory tier below on Upstash errors
  }
}

export async function checkRateLimit(
  key: string,
  tier: RateTier = "public",
): Promise<RateLimitResult> {
  const { limit, windowMs } = RATE_TIERS[tier];
  const bucketKey = `${tier}:${key}`;

  const upstashCount = await hitUpstash(bucketKey, windowMs);
  if (upstashCount !== null) {
    return {
      ok: upstashCount <= limit,
      limit,
      remaining: Math.max(0, limit - upstashCount),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
      backend: "upstash",
    };
  }

  const now = Date.now();
  const entry = memory.get(bucketKey);
  if (!entry || entry.resetAt <= now) {
    memory.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return { ok: true, limit, remaining: limit - 1, retryAfterSeconds: Math.ceil(windowMs / 1000), backend: "memory" };
  }
  entry.count += 1;
  return {
    ok: entry.count <= limit,
    limit,
    remaining: Math.max(0, limit - entry.count),
    retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    backend: "memory",
  };
}
