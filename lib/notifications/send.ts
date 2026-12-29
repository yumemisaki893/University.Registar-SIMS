import "server-only";
import { createHmac } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { emailBody, emailSubject, type NotificationType } from "@/lib/notifications/templates";
import { logger } from "@/lib/log";

export type { NotificationType };

export function unsubscribeToken(userId: string): string {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "dev-secret";
  return createHmac("sha256", secret).update(userId).digest("hex").slice(0, 24);
}

export function unsubscribeUrl(userId: string): string {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return `${base}/api/notifications/unsubscribe?userId=${userId}&token=${unsubscribeToken(userId)}`;
}

export type NotifyInput = {
  recipientId: string;
  type: NotificationType | string;
  title: string;
  body: string;
  linkUrl?: string;
  email?: boolean;
};

/**
 * In-app notification (+ optional Resend email when RESEND_API_KEY is set).
 * Email failures never break the calling mutation. Sent mail is audited
 * (`notification.email.sent`); skipped mail (no key / opted out) is logged only.
 */
export async function notify(input: NotifyInput) {
  const preference = await prisma.notificationPreference.findUnique({ where: { userId: input.recipientId } });
  const inAppEnabled = preference?.inAppEnabled ?? true;
  const emailEnabled = preference?.emailEnabled ?? true;

  let created: { id: string } | null = null;
  // Phase 9: web-push for the priority types (best-effort, never blocks in-app).
  const PUSH_TYPES = new Set(["enrollment.confirmed", "payment.recorded", "grades.approved", "document.issued"]);
  if (PUSH_TYPES.has(input.type)) {
    const { sendPush } = await import("@/lib/push");
    await sendPush(input.recipientId, { title: input.title, body: input.body, url: input.linkUrl }).catch(() => false);
  }
  if (inAppEnabled) {
    created = await prisma.notification.create({
      data: {
        recipientId: input.recipientId,
        type: input.type,
        title: input.title,
        body: input.body,
        linkUrl: input.linkUrl ?? null,
      },
      select: { id: true },
    });
  }

  if (input.email && emailEnabled) {
    const apiKey = process.env.RESEND_API_KEY;
    const user = await prisma.user.findUnique({ where: { id: input.recipientId }, select: { email: true } });
    if (apiKey && user?.email) {
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: process.env.RESEND_FROM ?? "University Registrar <notifications@example.edu>",
            to: [user.email],
            subject: emailSubject(input.type),
            text: emailBody({
              title: input.title,
              body: input.body,
              linkUrl: input.linkUrl,
              unsubscribeUrl: unsubscribeUrl(input.recipientId),
            }),
          }),
        });
        if (res.ok) {
          await writeAudit({
            actorId: null,
            action: "notification.email.sent",
            entityType: "Notification",
            entityId: created?.id ?? null,
            after: { recipientId: input.recipientId, type: input.type },
          }).catch(() => undefined);
        } else {
          logger.warn("notification email failed", { action: input.type, status: res.status });
        }
      } catch (err) {
        logger.warn("notification email failed", { action: input.type, error: String(err) });
      }
    }
  }
  return created;
}

/** Resolve a student's linked login user and notify them (no-op if unlinked). */
export async function notifyStudent(studentRecordId: string, input: Omit<NotifyInput, "recipientId">) {
  const user = await prisma.user.findUnique({
    where: { linkedStudentId: studentRecordId },
    select: { id: true },
  });
  if (!user) return null;
  return notify({ ...input, recipientId: user.id });
}

/** Notify every Admin (retention-blocked alerts etc.). */
export async function notifyAdmins(input: Omit<NotifyInput, "recipientId">) {
  const admins = await prisma.user.findMany({ where: { role: "ADMIN" }, select: { id: true } });
  for (const a of admins) {
    await notify({ ...input, recipientId: a.id });
  }
}
