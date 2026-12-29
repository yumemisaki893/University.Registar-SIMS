import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { checkRateLimit } from "@/lib/rate-limit";
import { getCurrentUser } from "@/lib/auth/session";

export const API_SCOPES = ["lrn:verify", "transfer:verify", "document:verify", "student:read:minimal", "enrollment:read:count_only"] as const;
export type ApiScope = (typeof API_SCOPES)[number];

function jwtSecret(): Uint8Array {
  const raw = process.env.API_JWT_SECRET ?? process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "dev-api-secret-change-me";
  return new TextEncoder().encode(raw);
}

export function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

export function newClientSecret(): string {
  return randomBytes(32).toString("base64url");
}

export interface ApiAccessToken {
  clientDbId: string;
  clientId: string;
  scopes: string[];
  userId?: string;
}

/** Issue a client-credentials access token (1h). */
export async function issueClientToken(client: { id: string; clientId: string; scopesJson: unknown }): Promise<string> {
  const scopes = (client.scopesJson as string[]) ?? [];
  return new SignJWT({ clientDbId: client.id, scopes })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(client.clientId)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(jwtSecret());
}

/** Issue a user-delegated code-token (30m) after authorize consent. */
export async function issueUserToken(userId: string, clientDbId: string, clientId: string, scopes: string[]): Promise<string> {
  return new SignJWT({ clientDbId, scopes, userId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(clientId)
    .setIssuedAt()
    .setExpirationTime("30m")
    .sign(jwtSecret());
}

export async function verifyBearer(request: Request): Promise<ApiAccessToken | null> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, jwtSecret());
    return {
      clientDbId: String(payload.clientDbId ?? ""),
      clientId: String(payload.sub ?? ""),
      scopes: (payload.scopes as string[]) ?? [],
      userId: payload.userId ? String(payload.userId) : undefined,
    };
  } catch {
    return null;
  }
}

export function hasScope(token: ApiAccessToken, scope: string): boolean {
  return token.scopes.includes(scope);
}

export async function authenticateClient(clientId: string, clientSecret: string) {
  const client = await prisma.apiClient.findUnique({ where: { clientId } });
  if (!client || !client.isActive) return null;
  const expected = Buffer.from(client.clientSecretHash, "hex");
  const actual = Buffer.from(hashSecret(clientSecret), "hex");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  return client;
}

export async function logApiRequest(clientDbId: string, method: string, path: string, statusCode: number, startedAt: number) {
  await prisma.apiRequestLog.create({
    data: { clientId: clientDbId, method, path, statusCode, durationMs: Date.now() - startedAt },
  }).catch(() => undefined);
}

export async function checkApiRateLimit(clientDbId: string, perMin: number): Promise<{ ok: boolean; retryAfterSeconds: number; remaining: number }> {
  // Tier limit is fixed at admin=300 in lib/rate-limit; enforce the client's own cap via DB count in-window.
  void checkRateLimit;
  const since = new Date(Date.now() - 60_000);
  const count = await prisma.apiRequestLog.count({ where: { clientId: clientDbId, requestedAt: { gt: since } } });
  if (count >= perMin) {
    await writeAudit({
      actorId: null,
      action: "api.request.ratelimited",
      entityType: "ApiClient",
      entityId: clientDbId,
      after: { actorKind: "api", perMin },
    }).catch(() => undefined);
    return { ok: false, retryAfterSeconds: 60, remaining: 0 };
  }
  return { ok: true, retryAfterSeconds: 0, remaining: Math.max(0, perMin - count) };
}

/** Session gate for the authorize consent screen. */
export async function requireSessionUser() {
  return getCurrentUser();
}
