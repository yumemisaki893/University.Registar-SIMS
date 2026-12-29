import "server-only";
import { setVapidDetails, sendNotification } from "web-push";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/log";

/**
 * Web Push (VAPID). Inert with a warning when VAPID_* env vars are unset —
 * [MANUAL] generate keys (npx web-push generate-vapid-keys) and set
 * NEXT_PUBLIC_VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT.
 */
function configured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

export function vapidPublicKey(): string | null {
  return process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null;
}

export async function sendPush(userId: string, payload: { title: string; body: string; url?: string }): Promise<boolean> {
  if (!configured()) {
    logger.info("push skipped (VAPID not configured)", { userId, action: "push" });
    return false;
  }
  setVapidDetails(
    process.env.VAPID_SUBJECT ?? "mailto:registrar@example.edu",
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );
  const sub = await prisma.pushSubscription.findUnique({ where: { userId } });
  if (!sub) return false;
  try {
    await sendNotification(
      { endpoint: sub.endpoint, keys: sub.keysJson as { p256dh: string; auth: string } },
      JSON.stringify(payload),
    );
    return true;
  } catch (err) {
    logger.warn("push send failed", { userId, action: "push", error: String(err) });
    return false;
  }
}
