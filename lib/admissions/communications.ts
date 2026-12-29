import "server-only";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { logger } from "@/lib/log";

/**
 * Applicant communications (Phase 10, deliverable 13).
 * All email goes through the Phase 5 Resend path (same payload shape as
 * lib/notifications/send.ts); applicants without a User account get email
 * only (Notification rows require a User FK), applicants with an account
 * additionally get an in-app Notification. Audit rows never contain the
 * applicant's email — recipient is recorded by applicantId + actorKind.
 */
export type AdmissionsEmailKind =
  | "application.started" | "application.submitted" | "application.documents_missing"
  | "application.exam_scheduled" | "application.interview_scheduled"
  | "application.decision_admit" | "application.decision_reject" | "application.decision_waitlist"
  | "application.offer_accepted" | "application.converted" | "application.withdrawn"
  | "application.magic_link_existing";

const SUBJECTS: Record<AdmissionsEmailKind, string> = {
  "application.started": "Your application portal access link",
  "application.magic_link_existing": "You already started an application",
  "application.submitted": "Application submitted",
  "application.documents_missing": "Documents needed to complete your application",
  "application.exam_scheduled": "Entrance exam schedule and admit card",
  "application.interview_scheduled": "Interview scheduled",
  "application.decision_admit": "Congratulations — admission offer",
  "application.decision_reject": "Admission decision",
  "application.decision_waitlist": "Waitlist notification",
  "application.offer_accepted": "Offer accepted — next steps",
  "application.converted": "You are now a student",
  "application.withdrawn": "Application withdrawn",
};

export async function notifyApplicant(
  applicantId: string,
  kind: AdmissionsEmailKind,
  input: { title: string; body: string; linkUrl?: string },
): Promise<void> {
  const applicant = await prisma.applicant.findUnique({
    where: { id: applicantId },
    select: { id: true, email: true, userId: true, applicationToken: true },
  });
  if (!applicant) return;
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const linkUrl = input.linkUrl ?? `${base}/apply/${applicant.applicationToken}`;

  // In-app notification only when the applicant has a User account.
  if (applicant.userId) {
    await prisma.notification.create({
      data: {
        recipientId: applicant.userId,
        type: `admissions.${kind}`,
        title: input.title,
        body: input.body,
        linkUrl,
      },
    }).catch(() => undefined);
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    logger.info("admissions email skipped (RESEND_API_KEY unset)", { action: kind });
    return;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.RESEND_FROM ?? "Admissions <admissions@example.edu>",
        to: [applicant.email],
        subject: SUBJECTS[kind],
        text: `${input.title}\n\n${input.body}\n\n${linkUrl}`,
      }),
    });
    if (res.ok) {
      await writeAudit({
        actorId: null,
        action: "notification.email.sent",
        entityType: "Applicant",
        entityId: applicant.id,
        after: { type: `admissions.${kind}`, actorKind: "APPLICANT" },
      }).catch(() => undefined);
    } else {
      logger.warn("admissions email failed", { action: kind, status: res.status });
    }
  } catch (err) {
    logger.warn("admissions email failed", { action: kind, error: String(err) });
  }
}

/** Notify all admissions officers + admins about a queue event (in-app only). */
export async function notifyAdmissionsQueue(title: string, body: string, linkUrl?: string) {
  const users = await prisma.user.findMany({
    where: { role: { in: ["ADMISSIONS_OFFICER", "ADMIN"] } },
    select: { id: true },
  }).catch(() => []);
  for (const u of users) {
    await prisma.notification.create({
      data: { recipientId: u.id, type: "admissions.queue", title, body, linkUrl: linkUrl ?? null },
    }).catch(() => undefined);
  }
}
