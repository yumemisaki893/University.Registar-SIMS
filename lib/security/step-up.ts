import { cookies, headers } from "next/headers";
import { createHash, createHmac, randomInt } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { notify } from "@/lib/notifications/send";
import { hashIp } from "@/lib/security/network";

export const STEPUP_COOKIE = "stepup-verified";

function signStepUp(userId: string, ts: number): string {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "dev-secret";
  return createHmac("sha256", secret).update(`${userId}:${ts}`).digest("hex");
}

export async function markStepUpVerified(userId: string): Promise<void> {
  const ts = Date.now();
  const store = await cookies();
  store.set(STEPUP_COOKIE, `${userId}.${ts}.${signStepUp(userId, ts)}`, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 1800 });
}

export async function isStepUpFresh(userId: string): Promise<boolean> {
  try {
    const store = await cookies();
    const raw = store.get(STEPUP_COOKIE)?.value;
    if (!raw) return false;
    const [uid, tsStr, sig] = raw.split(".");
    if (uid !== userId) return false;
    const ts = Number(tsStr);
    if (!Number.isFinite(ts) || Date.now() - ts > 30 * 60000) return false;
    return sig === signStepUp(uid, ts);
  } catch {
    return false;
  }
}

export async function createStepUpChallenge(userId: string, context: { action: string; entityId?: string | null; type?: "EMAIL_OTP" | "WEBAUTHN_PASSKEY" | "MFA_TOTP" }): Promise<{ id: string; code?: string }> {
  const type = context.type ?? "EMAIL_OTP";
  const code = type === "EMAIL_OTP" ? String(randomInt(100000, 1000000)) : undefined;
  const codeHash = code ? createHash("sha256").update(code).digest("hex") : null;
  const row = await prisma.stepUpChallenge.create({
    data: {
      userId,
      challengeType: type as never,
      expiresAt: new Date(Date.now() + 5 * 60000),
      contextJson: { action: context.action, entityId: context.entityId ?? null, codeHash } as never,
    },
    select: { id: true },
  });
  await writeAudit({ actorId: userId, action: "security.stepup.issued", entityType: "StepUpChallenge", entityId: row.id, after: { action: context.action, type } }).catch(() => undefined);
  if (code) {
    await notify({
      recipientId: userId,
      type: "security.stepup.required",
      title: "Verification code required",
      body: `Your verification code for ${context.action} is ${code}. It expires in 5 minutes. Never share it.`,
      linkUrl: "/account/devices",
      email: true,
    }).catch(() => undefined);
  }
  return { id: row.id, code };
}

export async function verifyStepUpChallenge(challengeId: string, code: string): Promise<{ verified: boolean; reason?: string }> {
  const challenge = await prisma.stepUpChallenge.findUnique({ where: { id: challengeId } });
  if (!challenge) return { verified: false, reason: "Challenge not found." };
  if (challenge.consumedAt) return { verified: false, reason: "Challenge already used." };
  if (challenge.expiresAt < new Date()) return { verified: false, reason: "Challenge expired." };
  const ctx = (challenge.contextJson ?? {}) as { codeHash?: string };
  let ok = false;
  if (challenge.challengeType === "EMAIL_OTP") {
    ok = Boolean(ctx.codeHash && createHash("sha256").update(code.trim()).digest("hex") === ctx.codeHash);
  } else if (challenge.challengeType === "WEBAUTHN_PASSKEY") {
    const user = await prisma.user.findUnique({ where: { id: challenge.userId }, select: { webauthnCredentialsJson: true } }).catch(() => null);
    ok = Boolean(user?.webauthnCredentialsJson);
  }
  if (!ok) {
    await writeAudit({ actorId: challenge.userId, action: "security.stepup.failed", entityType: "StepUpChallenge", entityId: challengeId, outcome: "FAILURE" }).catch(() => undefined);
    return { verified: false, reason: "Invalid or expired code." };
  }
  await prisma.stepUpChallenge.update({ where: { id: challengeId }, data: { consumedAt: new Date() } });
  await writeAudit({ actorId: challenge.userId, action: "security.stepup.consumed", entityType: "StepUpChallenge", entityId: challengeId }).catch(() => undefined);
  await markStepUpVerified(challenge.userId);
  return { verified: true };
}

/** Current request IP hash for audit/device rows. */
export async function currentIpHash(): Promise<string | null> {
  try {
    const h = await headers();
    const fwd = h.get("x-forwarded-for") ?? h.get("x-real-ip");
    return hashIp(fwd?.split(",")[0]?.trim() ?? null);
  } catch {
    return null;
  }
}
