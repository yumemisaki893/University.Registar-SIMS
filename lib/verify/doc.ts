"use server";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { checkRateLimit } from "@/lib/rate-limit";
import { DOC_VERIFY_KEYS } from "@/lib/verify/keys";

/**
 * PUBLIC document verification — unauthenticated, rate-limited (10/min/IP),
 * allowlist-only masked payload (same discipline as Phase 5 /verify).
 * Never returns the PDF URL or unmasked personal data; logs `document.verify.public`.
 */
export type PublicDocumentResult = {
  valid: boolean;
  reason?: "revoked" | "not_found" | "rate_limited";
  kind?: string;
  recipientMasked?: string;
  program?: string;
  issuedAt?: string | null;
  institution?: string;
  firstPageUrl?: string | null;
  revokeReason?: string | null;
  revokedAt?: string | null;
  attemptsRemaining: number;
  retryAfterSeconds?: number;
};

async function ipHash(): Promise<string> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "unknown").split(",")[0]?.trim() ?? "unknown";
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}

export async function verifyDocumentPublic(code: string): Promise<PublicDocumentResult> {
  const hash = await ipHash();
  const institution = process.env.NEXT_PUBLIC_INSTITUTION_NAME ?? "University Registrar";
  const finish = async (result: PublicDocumentResult) => {
    await writeAudit({
      actorId: null,
      action: "document.verify.public",
      entityType: "GeneratedDocument",
      entityId: code,
      after: { actorKind: "public", ipHash: hash, valid: result.valid, reason: result.reason ?? null },
    }).catch(() => undefined);
    const picked: Record<string, unknown> = {};
    for (const k of DOC_VERIFY_KEYS) {
      if (k in result) picked[k] = (result as Record<string, unknown>)[k];
    }
    return picked as unknown as PublicDocumentResult;
  };

  const since = new Date(Date.now() - 60_000);
  const [libCheck, recent] = await Promise.all([
    checkRateLimit(`verify-doc:${hash}`, "public"),
    prisma.publicVerifyAttempt.count({ where: { ipHash: hash, createdAt: { gt: since } } }),
  ]);
  const used = Math.max(recent, libCheck.limit - libCheck.remaining);
  const attemptsRemaining = Math.max(0, 10 - used);
  if (!libCheck.ok || recent >= 10) {
    return finish({ valid: false, reason: "rate_limited", attemptsRemaining: 0, retryAfterSeconds: libCheck.retryAfterSeconds });
  }
  await prisma.publicVerifyAttempt.create({ data: { ipHash: hash, sid: code } }).catch(() => undefined);

  const doc = await prisma.generatedDocument.findUnique({
    where: { verificationCode: code },
    include: { student: { select: { firstName: true, lastName: true, program: true } } },
  });
  if (!doc) return finish({ valid: false, reason: "not_found", attemptsRemaining, institution });
  const pages = (doc.pageBlobUrlsJson as string[] | null) ?? [];
  const base = {
    kind: doc.kind,
    recipientMasked: `${doc.student.firstName} ${doc.student.lastName[0] ?? ""}.`,
    program: doc.student.program,
    issuedAt: doc.issuedAt.toISOString(),
    institution,
    attemptsRemaining,
  };
  if (doc.revokedAt) {
    return finish({
      ...base,
      valid: false,
      reason: "revoked",
      revokeReason: doc.revokeReason ?? null,
      revokedAt: doc.revokedAt.toISOString(),
      firstPageUrl: null,
    });
  }
  return finish({ ...base, valid: true, firstPageUrl: pages[0] ?? null });
}
