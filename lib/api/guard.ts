import "server-only";
import { NextResponse } from "next/server";
import { verifyBearer, hasScope, checkApiRateLimit, logApiRequest, type ApiAccessToken } from "@/lib/api/auth";
import { prisma } from "@/lib/prisma";

export type ApiGuardResult =
  | { ok: true; token: ApiAccessToken; rateLimitPerMin: number }
  | { ok: false; response: NextResponse };

/** Shared bearer + scope + per-client rate-limit gate for /api/v1/* routes. */
export async function guardApiRequest(request: Request, requiredScope: string, startedAt: number): Promise<ApiGuardResult> {
  const token = await verifyBearer(request);
  const path = new URL(request.url).pathname;
  if (!token) {
    return { ok: false, response: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  }
  if (!hasScope(token, requiredScope)) {
    await logApiRequest(token.clientDbId, request.method, path, 403, startedAt);
    return { ok: false, response: NextResponse.json({ error: "insufficient_scope", required: requiredScope }, { status: 403 }) };
  }
  const client = await prisma.apiClient.findUnique({ where: { id: token.clientDbId }, select: { rateLimitPerMin: true, isActive: true } });
  if (!client || !client.isActive) {
    return { ok: false, response: NextResponse.json({ error: "client_inactive" }, { status: 401 }) };
  }
  const rate = await checkApiRateLimit(token.clientDbId, client.rateLimitPerMin);
  if (!rate.ok) {
    await logApiRequest(token.clientDbId, request.method, path, 429, startedAt);
    return {
      ok: false,
      response: NextResponse.json({ error: "rate_limited" }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds), "X-RateLimit-Limit": String(client.rateLimitPerMin), "X-RateLimit-Remaining": "0" } }),
    };
  }
  return { ok: true, token, rateLimitPerMin: client.rateLimitPerMin };
}

export function apiJson(body: unknown, status = 200, rateLimitPerMin?: number, remaining?: number): NextResponse {
  const headers: Record<string, string> = {};
  if (rateLimitPerMin !== undefined) headers["X-RateLimit-Limit"] = String(rateLimitPerMin);
  if (remaining !== undefined) headers["X-RateLimit-Remaining"] = String(remaining);
  return NextResponse.json(body, { status, headers });
}
