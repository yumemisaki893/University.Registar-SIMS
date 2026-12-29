import "server-only";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { writeAudit, type AuditAction } from "@/lib/audit/log";

/**
 * Applicant token sessions (Phase 10). Applicants do NOT get User accounts at
 * application time (spec rule) — the token-scoped cookie below is their only
 * credential until conversion creates a real User. The raw token is never
 * stored in audit logs: audits use actorId=null + metadata.actorKind='APPLICANT'
 * + actorRef = sha256(token) (Phase 9 convention).
 */
export const APPLICANT_COOKIE = "applicant-token";
const SESSION_DAYS = () => Number(process.env.APPLICANT_SESSION_DAYS ?? 30);

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function setApplicantSession(token: string): Promise<void> {
  const store = await cookies();
  store.set(APPLICANT_COOKIE, token, {
    httpOnly: true, sameSite: "lax", path: "/apply",
    maxAge: SESSION_DAYS() * 24 * 60 * 60,
  });
}

/** Resolve the applicant behind the cookie (or an explicitly passed token). */
export async function getApplicantByToken(tokenArg?: string) {
  let token = tokenArg;
  if (!token) {
    const store = await cookies();
    token = store.get(APPLICANT_COOKIE)?.value;
  }
  if (!token) return null;
  // Tokens minted at startApplication are stored both raw (applicationToken,
  // unique lookup used by the spec model) and hashed (tokenHash). Accept either.
  const byHash = await prisma.applicant.findUnique({ where: { tokenHash: hashToken(token) } }).catch(() => null);
  if (byHash) return byHash;
  return prisma.applicant.findUnique({ where: { applicationToken: token } }).catch(() => null);
}

/** Audit write for applicant-initiated actions. Never logs email or raw token. */
export async function auditApplicant(
  token: string,
  action: AuditAction,
  entityType: string,
  entityId: string | null,
  after?: Record<string, unknown>,
) {
  await writeAudit({
    actorId: null,
    action,
    entityType,
    entityId,
    after: { ...(after ?? {}), actorKind: "APPLICANT", actorRef: hashToken(token).slice(0, 16) },
  }).catch(() => undefined);
}
