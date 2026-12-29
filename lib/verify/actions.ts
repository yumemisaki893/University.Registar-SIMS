"use server";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { checkRateLimit } from "@/lib/rate-limit";
import { logger } from "@/lib/log";

/**
 * PUBLIC verification — the sole unauthenticated Server Action in the codebase.
 * Rate-limited (10/min/IP, DB-backed attempt log + lib/rate-limit tiers).
 * Returns ONLY the allowlisted masked payload below — never LRN, email, phone,
 * address, DOB, or full name. (`verify.public` audit rows carry actorKind=public
 * + hashed IP because AuditLog.userId is an FK to User.)
 */
export type PublicVerifyResult = {
  valid: boolean;
  reason?:
    | "revoked"
    | "expired"
    | "regenerate"
    | "not_found"
    | "token_mismatch"
    | "disabled"
    | "rate_limited";
  studentNameMasked?: string;
  program?: string;
  status?: string;
  photoThumbUrl?: string | null;
  issuedAt?: string | null;
  expiresAt?: string | null;
  frontPngUrl?: string | null;
  attemptsRemaining: number;
  retryAfterSeconds?: number;
};

/** Explicit allowlist — a test asserts responses contain only these keys. */
import { PUBLIC_VERIFY_KEYS } from "@/lib/verify/keys";

async function clientIpHash(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "unknown";
  const ip = forwarded.split(",")[0]?.trim() ?? "unknown";
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}

export async function verifyPublic(sid: string, token?: string | null): Promise<PublicVerifyResult> {
  const ipHash = await clientIpHash();
  const since = new Date(Date.now() - 60_000);
  const [libCheck, recentAttempts] = await Promise.all([
    checkRateLimit(`verify:${ipHash}`, "public"),
    prisma.publicVerifyAttempt.count({ where: { ipHash, createdAt: { gt: since } } }),
  ]);
  const attemptsUsed = Math.max(recentAttempts, libCheck.limit - libCheck.remaining);
  const attemptsRemaining = Math.max(0, 10 - attemptsUsed);

  const respond = async (result: PublicVerifyResult, success: boolean) => {
    await prisma.publicVerifyAttempt.create({ data: { ipHash, sid: sid || null, success } }).catch(() => undefined);
    await writeAudit({
      actorId: null,
      action: "verify.public",
      entityType: "Student",
      entityId: sid || null,
      after: { actorKind: "public", ipHash, valid: result.valid, reason: result.reason ?? null },
    }).catch(() => undefined);
    logger.info("verify.public", { action: "verify.public", valid: result.valid, reason: result.reason });
    // Enforce the allowlist structurally.
    const picked: Record<string, unknown> = {};
    for (const k of PUBLIC_VERIFY_KEYS) {
      if (k in result) picked[k] = (result as Record<string, unknown>)[k];
    }
    return picked as unknown as PublicVerifyResult;
  };

  if (!libCheck.ok || recentAttempts >= 10) {
    return respond(
      { valid: false, reason: "rate_limited", attemptsRemaining: 0, retryAfterSeconds: libCheck.retryAfterSeconds },
      false,
    );
  }

  const student = await prisma.student.findUnique({
    where: { id: sid },
    select: {
      firstName: true, lastName: true, program: true, status: true, photoUrl: true,
      publicVerifyToken: true, publicVerifyEnabled: true, softDeleted: true,
    },
  });
  if (!student || student.softDeleted) {
    return respond({ valid: false, reason: "not_found", attemptsRemaining }, false);
  }
  if (!student.publicVerifyEnabled) {
    return respond({ valid: false, reason: "disabled", attemptsRemaining }, false);
  }
  // v1 QRs (no token) and missing tokens → regenerate with v2.
  if (!token) {
    return respond({ valid: false, reason: "regenerate", attemptsRemaining }, false);
  }
  if (!student.publicVerifyToken || student.publicVerifyToken !== token) {
    return respond({ valid: false, reason: "token_mismatch", attemptsRemaining }, false);
  }

  const latest = await prisma.generatedId.findFirst({
    where: { studentId: sid },
    orderBy: { createdAt: "desc" },
    select: { frontPngBlobUrl: true, revokedAt: true, createdAt: true, termId: true },
  });
  if (!latest) {
    return respond({ valid: false, reason: "not_found", attemptsRemaining }, false);
  }
  if (latest.revokedAt) {
    return respond({ valid: false, reason: "revoked", attemptsRemaining }, false);
  }

  let expiresAt: Date;
  if (latest.termId) {
    const term = await prisma.term.findUnique({ where: { id: latest.termId }, select: { endDate: true } });
    expiresAt = term?.endDate ?? new Date(latest.createdAt.getTime() + 365 * 24 * 60 * 60 * 1000);
  } else {
    expiresAt = new Date(latest.createdAt.getTime() + 365 * 24 * 60 * 60 * 1000);
  }
  if (expiresAt < new Date()) {
    return respond(
      {
        valid: false, reason: "expired", attemptsRemaining,
        issuedAt: latest.createdAt.toISOString(), expiresAt: expiresAt.toISOString(),
      },
      false,
    );
  }

  return respond(
    {
      valid: true,
      studentNameMasked: `${student.firstName} ${student.lastName[0] ?? ""}.`,
      program: student.program,
      status: student.status,
      photoThumbUrl: student.photoUrl ?? null,
      issuedAt: latest.createdAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      frontPngUrl: latest.frontPngBlobUrl,
      attemptsRemaining,
    },
    true,
  );
}
