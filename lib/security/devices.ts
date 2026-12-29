"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { writeAudit } from "@/lib/audit/log";
import { deviceRegistrationSchema } from "@/lib/enterprise/schemas";
import { createStepUpChallenge, verifyStepUpChallenge, currentIpHash } from "@/lib/security/step-up";
import { notify } from "@/lib/notifications/send";
import { revalidateTag } from "next/cache";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err && typeof err === "object" && "code" in err && "status" in err) {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  return toActionError(err);
}

/** Register/refresh the current device from its fingerprint (called by the account page). */
export async function registerDevice(input: unknown): Promise<ActionResult<{ id: string; isTrusted: boolean; isNew: boolean }>> {
  try {
    const data = deviceRegistrationSchema.parse(input);
    const actor = await requireUser();
    const ipHash = await currentIpHash();
    const existing = await prisma.deviceRegistration.findUnique({
      where: { userId_deviceFingerprint: { userId: actor.id, deviceFingerprint: data.fingerprint } },
    }).catch(() => null);
    if (existing && !existing.revokedAt) {
      await prisma.deviceRegistration.update({
        where: { id: existing.id },
        data: { lastSeenAt: new Date(), lastSeenIpHash: ipHash, deviceName: data.deviceName ?? existing.deviceName, platform: data.platform ?? existing.platform, browser: data.browser ?? existing.browser },
      });
      return { ok: true, data: { id: existing.id, isTrusted: existing.isTrusted, isNew: false } };
    }
    const created = await prisma.deviceRegistration.create({
      data: {
        userId: actor.id,
        deviceFingerprint: data.fingerprint,
        deviceName: data.deviceName ?? null,
        platform: data.platform ?? null,
        browser: data.browser ?? null,
        isTrusted: false,
        lastSeenAt: new Date(),
        lastSeenIpHash: ipHash,
      },
      select: { id: true, isTrusted: true },
    });
    await writeAudit({ actorId: actor.id, action: "security.device.register", entityType: "DeviceRegistration", entityId: created.id, actorRole: actor.role, after: { platform: data.platform ?? null } }).catch(() => undefined);
    await writeAudit({ actorId: actor.id, action: "auth.device.new", entityType: "DeviceRegistration", entityId: created.id, actorRole: actor.role }).catch(() => undefined);
    await notify({
      recipientId: actor.id,
      type: "security.device.new",
      title: "New device signed in",
      body: `A new device (${data.platform ?? "unknown"}) was seen on your account. If this wasn't you, revoke it immediately.`,
      linkUrl: "/account/devices",
      email: true,
    }).catch(() => undefined);
    return { ok: true, data: { id: created.id, isTrusted: created.isTrusted, isNew: true } };
  } catch (err) { return fail(err); }
}

/** Step 1 of trusting a device: issue an EMAIL_OTP challenge bound to the device. */
export async function requestDeviceTrustChallenge(deviceId: string): Promise<ActionResult<{ challengeId: string; code?: string }>> {
  try {
    const actor = await requireUser();
    const device = await prisma.deviceRegistration.findUniqueOrThrow({ where: { id: deviceId } });
    if (device.userId !== actor.id) throw Object.assign(new Error("Device does not belong to you."), { code: "FORBIDDEN", status: 403 });
    const challenge = await createStepUpChallenge(actor.id, { action: "device.trust", entityId: deviceId, type: "EMAIL_OTP" });
    return { ok: true, data: { challengeId: challenge.id, code: challenge.code } };
  } catch (err) { return fail(err); }
}

/** Step 2: verify OTP and mark the device trusted. */
export async function confirmDeviceTrust(deviceId: string, challengeId: string, code: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const device = await prisma.deviceRegistration.findUniqueOrThrow({ where: { id: deviceId } });
    if (device.userId !== actor.id) throw Object.assign(new Error("Device does not belong to you."), { code: "FORBIDDEN", status: 403 });
    const verified = await verifyStepUpChallenge(challengeId, code);
    if (!verified.verified) {
      return { ok: false, error: { code: "STEPUP_FAILED", status: 422, message: verified.reason ?? "Verification failed." } };
    }
    await prisma.deviceRegistration.update({
      where: { id: deviceId },
      data: { isTrusted: true, trustedAt: new Date(), trustedById: actor.id },
    });
    await writeAudit({ actorId: actor.id, action: "security.device.trust", entityType: "DeviceRegistration", entityId: deviceId, actorRole: actor.role }).catch(() => undefined);
    await notify({ recipientId: actor.id, type: "security.device.trusted", title: "Device trusted", body: "This device is now trusted for step-up-free access where policy allows.", linkUrl: "/account/devices" }).catch(() => undefined);
    revalidateTag("devices", "max");
    return { ok: true, data: { id: deviceId } };
  } catch (err) { return fail(err); }
}

export async function revokeDevice(deviceId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(3) }).parse({ reason });
    const actor = await requireUser();
    const device = await prisma.deviceRegistration.findUniqueOrThrow({ where: { id: deviceId } });
    const isAdmin = ["ADMIN", "ICT_ADMIN"].includes(actor.role);
    if (device.userId !== actor.id && !isAdmin) throw Object.assign(new Error("You may revoke only your own devices (or as ICT_ADMIN/ADMIN)."), { code: "FORBIDDEN", status: 403 });
    await prisma.deviceRegistration.update({
      where: { id: deviceId },
      data: { revokedAt: new Date(), revokedById: actor.id, revocationReason: parsed.reason, isTrusted: false },
    });
    // JWT sessions are not device-scoped: bump tokenVersion to force re-authentication everywhere (documented).
    await prisma.user.update({ where: { id: device.userId }, data: { tokenVersion: { increment: 1 } } }).catch(() => undefined);
    await writeAudit({ actorId: actor.id, action: "security.device.revoke", entityType: "DeviceRegistration", entityId: deviceId, actorRole: actor.role, after: { reason: parsed.reason } }).catch(() => undefined);
    await notify({ recipientId: device.userId, type: "security.device.revoked", title: "Device access revoked", body: `A device was revoked (${parsed.reason}). You have been signed out everywhere; sign in again.`, linkUrl: "/account/devices" }).catch(() => undefined);
    revalidateTag("devices", "max");
    return { ok: true, data: { id: deviceId } };
  } catch (err) { return fail(err); }
}

export async function listMyDevices(): Promise<Array<Record<string, unknown>>> {
  const actor = await requireUser();
  const rows = await prisma.deviceRegistration.findMany({
    where: { userId: actor.id, revokedAt: null },
    orderBy: { lastSeenAt: "desc" },
    take: 50,
  }).catch(() => []);
  return JSON.parse(JSON.stringify(rows)) as Array<Record<string, unknown>>;
}
