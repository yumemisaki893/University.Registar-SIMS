"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { interviewResultSchema, interviewScheduleSchema, reasonSchema } from "@/lib/admissions/schemas";
import { notifyApplicant } from "@/lib/admissions/communications";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  return toActionError(err);
}

const INTERVIEWER_ROLES = ["ADMISSIONS_EVALUATOR", "ADMISSIONS_OFFICER", "ADMIN"] as const;

async function assertInterviewers(interviewerIds: string[]): Promise<void> {
  const users = await prisma.user.findMany({ where: { id: { in: interviewerIds } }, select: { id: true, role: true } });
  const invalid = users.filter((u) => !(INTERVIEWER_ROLES as readonly string[]).includes(u.role));
  if (invalid.length || users.length !== interviewerIds.length) {
    throw new ForbiddenError("Interviewers must be ADMISSIONS_EVALUATOR, ADMISSIONS_OFFICER, or ADMIN users.");
  }
}

export async function scheduleInterview(applicationId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = interviewScheduleSchema.parse(input);
    await assertInterviewers(data.interviewerIds);
    const app = await prisma.application.findUniqueOrThrow({ where: { id: applicationId } });
    const row = await withAudit(
      { action: "admissions.interview.schedule", entityType: "Interview", roles: ["ADMIN", "ADMISSIONS_OFFICER"] },
      async (tx, actor) => {
        const created = await tx.interview.create({
          data: {
            applicationId,
            scheduledAt: data.scheduledAt,
            durationMinutes: data.durationMinutes,
            interviewerIdsJson: data.interviewerIds as never,
            venue: data.venue ?? null,
            mode: data.mode,
            meetingUrl: data.meetingUrl ?? null,
            recordedById: actor.id,
          },
          select: { id: true },
        });
        await tx.application.update({ where: { id: applicationId }, data: { status: "INTERVIEW_SCHEDULED" } });
        return { entityId: created.id, value: created };
      },
    );
    await notifyApplicant(app.applicantId, "application.interview_scheduled", {
      title: "Interview scheduled",
      body: `Your interview is scheduled for ${data.scheduledAt.toISOString().slice(0, 16).replace("T", " ")} (${data.mode}${data.venue ? `, ${data.venue}` : ""}${data.meetingUrl ? `, ${data.meetingUrl}` : ""}).`,
    });
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function rescheduleInterview(interviewId: string, newScheduledAt: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { reason: r } = reasonSchema.parse({ reason });
    const when = z.coerce.date().parse(newScheduledAt);
    const row = await withAudit(
      { action: "admissions.interview.reschedule", entityType: "Interview", roles: ["ADMIN", "ADMISSIONS_OFFICER"] },
      async (tx) => {
        const updated = await tx.interview.update({
          where: { id: interviewId },
          data: { scheduledAt: when, status: "RESCHEDULED", notes: r },
          select: { id: true, applicationId: true },
        });
        return { entityId: interviewId, value: { id: updated.id, reason: r } };
      },
    );
    const iv = await prisma.interview.findUnique({ where: { id: interviewId }, include: { application: { select: { applicantId: true } } } });
    if (iv) {
      await notifyApplicant(iv.application.applicantId, "application.interview_scheduled", {
        title: "Interview rescheduled",
        body: `Your interview moved to ${when.toISOString().slice(0, 16).replace("T", " ")}.`,
      }).catch(() => undefined);
    }
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function cancelInterview(interviewId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { reason: r } = reasonSchema.parse({ reason });
    const row = await withAudit(
      { action: "admissions.interview.cancel", entityType: "Interview", roles: ["ADMIN", "ADMISSIONS_OFFICER"] },
      async (tx) => {
        const updated = await tx.interview.update({
          where: { id: interviewId },
          data: { status: "CANCELLED", notes: r },
          select: { id: true },
        });
        return { entityId: interviewId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordInterviewResult(interviewId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const data = interviewResultSchema.parse(input);
    const iv = await prisma.interview.findUniqueOrThrow({ where: { id: interviewId } });
    const allowedRoles = [...INTERVIEWER_ROLES] as string[];
    const isInterviewer = ((iv.interviewerIdsJson as string[]) ?? []).includes(actor.id);
    if (!isInterviewer && !allowedRoles.includes(actor.role)) throw new ForbiddenError("Only assigned interviewers, evaluators, officers, or Admin may record results.");
    if (actor.role === "ADMISSIONS_EVALUATOR" && !isInterviewer) throw new ForbiddenError("Evaluators may record results only for interviews assigned to them.");
    const row = await withAudit(
      { action: "admissions.interview.result", entityType: "Interview", roles: ["ADMIN", "ADMISSIONS_OFFICER", "ADMISSIONS_EVALUATOR"] },
      async (tx) => {
        const updated = await tx.interview.update({
          where: { id: interviewId },
          data: {
            status: data.noShow ? "NO_SHOW" : "COMPLETED",
            attended: data.attended,
            noShow: data.noShow,
            scoreJson: (data.scoreJson ?? null) as never,
            overallScore: data.overallScore ?? data.scoreJson?.overall ?? null,
            notes: data.notes ?? null,
            recommendation: data.recommendation ?? null,
            recordedById: actor.id,
            recordedAt: new Date(),
          },
          select: { id: true, applicationId: true },
        });
        if (!data.noShow) {
          await tx.application.updateMany({
            where: { id: updated.applicationId, status: "INTERVIEW_SCHEDULED" },
            data: { status: "INTERVIEW_COMPLETED" },
          });
        }
        return { entityId: interviewId, value: { id: updated.id } };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/** Officer queue: interviews grouped by day for a cycle. */
export async function getInterviewQueue(cycleId: string): Promise<ActionResult<Record<string, unknown>>> {
  try {
    await requireRole("ADMIN", "ADMISSIONS_OFFICER");
    const rows = await prisma.interview.findMany({
      where: { application: { cycleId }, status: { in: ["SCHEDULED", "RESCHEDULED"] } },
      orderBy: { scheduledAt: "asc" },
      take: 500,
      include: { application: { include: { applicant: { select: { firstName: true, lastName: true } } } } },
    });
    const byDay = new Map<string, typeof rows>();
    for (const r of rows) {
      const day = r.scheduledAt.toISOString().slice(0, 10);
      byDay.set(day, [...(byDay.get(day) ?? []), r]);
    }
    return {
      ok: true,
      data: JSON.parse(JSON.stringify(Object.fromEntries(byDay))) as Record<string, unknown>,
    };
  } catch (err) { return fail(err); }
}
