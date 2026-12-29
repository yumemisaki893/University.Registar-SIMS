"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { examScoreSchema, entranceExamCreateSchema, examScheduleSchema } from "@/lib/admissions/schemas";
import { getApplicantByToken } from "@/lib/admissions/session";
import { notifyApplicant } from "@/lib/admissions/communications";
import { buildAdmitCardPdf } from "@/lib/admissions/pdf";
import { storeFile } from "@/lib/admissions/storage";
import { revalidateTag } from "next/cache";
import { logger } from "@/lib/log";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  if (err && typeof err === "object" && "code" in err && "status" in err) {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  return toActionError(err);
}

export async function createExam(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = entranceExamCreateSchema.parse(input);
    const exam = await withAudit(
      { action: "admissions.exam.create", entityType: "EntranceExam", roles: ["ADMIN", "ADMISSIONS_OFFICER"] },
      async (tx, actor) => {
        const row = await tx.entranceExam.create({
          data: {
            cycleId: data.cycleId, name: data.name, examDate: data.examDate,
            startTime: data.startTime, endTime: data.endTime, venue: data.venue,
            capacity: data.capacity, maxScore: data.maxScore, passingScore: data.passingScore,
            instructions: data.instructions ?? null, createdById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: row.id, value: row };
      },
    );
    return { ok: true, data: exam };
  } catch (err) { return fail(err); }
}

async function assertApplicantOwnsApplication(token: string | undefined, applicationId: string) {
  const actor = await requireUser().catch(() => null);
  if (actor && (actor.role === "ADMIN" || actor.role === "ADMISSIONS_OFFICER" || actor.role === "REGISTRAR")) return;
  const applicant = await getApplicantByToken(token);
  if (!applicant) throw new ForbiddenError("Invalid application link.");
  const app = await prisma.application.findFirst({ where: { id: applicationId, applicantId: applicant.id } });
  if (!app) throw new ForbiddenError("Application not found for this applicant.");
}

/** Register an application for an exam: capacity + duplicate checks, seat assignment, admit card PDF. */
export async function registerApplicantForExam(
  examId: string,
  applicationId: string,
  token?: string,
  seat?: { seatNumber?: string; room?: string },
): Promise<ActionResult<{ scheduleId: string; seatNumber: string | null; admitCardUrl: string }>> {
  try {
    await assertApplicantOwnsApplication(token, applicationId);
    const parsed = examScheduleSchema.parse({ applicationId, seatNumber: seat?.seatNumber, room: seat?.room });
    const result = await prisma.$transaction(async (tx) => {
      const exam = await tx.entranceExam.findUniqueOrThrow({ where: { id: examId } });
      const app = await tx.application.findUniqueOrThrow({
        where: { id: applicationId },
        include: { applicant: true },
      });
      if (app.cycleId !== exam.cycleId) throw new Error("Application is not in this exam's cycle.");
      if (exam.registeredCount >= exam.capacity) {
        const e = new Error("QUOTA_FULL"); (e as Error & { code: string }).code = "QUOTA_FULL";
        Object.assign(e, { code: "QUOTA_FULL", status: 409 });
        throw e;
      }
      const existing = await tx.entranceExamSchedule.findUnique({ where: { examId_applicationId: { examId, applicationId } } });
      if (existing) return { schedule: existing, exam, app, fresh: false };
      const seatNumber = parsed.seatNumber ?? `S-${String(exam.registeredCount + 1).padStart(4, "0")}`;
      const schedule = await tx.entranceExamSchedule.create({
        data: { examId, applicationId, seatNumber, room: parsed.room ?? null },
      });
      await tx.entranceExam.update({ where: { id: examId }, data: { registeredCount: { increment: 1 } } });
      await tx.application.update({ where: { id: applicationId }, data: { status: "EXAM_SCHEDULED" } });
      return { schedule, exam, app, fresh: true };
    });
    if (!result.fresh) {
      return { ok: true, data: { scheduleId: result.schedule.id, seatNumber: result.schedule.seatNumber, admitCardUrl: result.schedule.admitCardUrl ?? "" } };
    }
    // Admit card (flat pdf-lib; Phase 6 PSD template optional).
    const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
    const verifyUrl = `${base}/apply/${result.app.applicant.applicationToken}`;
    const card = await buildAdmitCardPdf({
      applicantName: `${result.app.applicant.lastName}, ${result.app.applicant.firstName}`,
      applicationNumber: result.app.applicationNumber,
      program: result.app.program,
      examName: result.exam.name,
      examDate: result.exam.examDate.toISOString().slice(0, 10),
      startTime: result.exam.startTime.toISOString().slice(11, 16),
      endTime: result.exam.endTime.toISOString().slice(11, 16),
      venue: result.exam.venue,
      seatNumber: result.schedule.seatNumber,
      room: result.schedule.room,
      instructions: result.exam.instructions,
      verifyUrl,
      qrPayload: JSON.stringify({ applicationId, examId }),
    }).catch(() => null);
    let admitCardUrl = "";
    if (card) {
      admitCardUrl = await storeFile(`applications/${applicationId}/exam/${examId}/admit-card.pdf`, card, "application/pdf");
      await prisma.entranceExamSchedule.update({ where: { id: result.schedule.id }, data: { admitCardUrl } });
    } else {
      logger.warn("admit card generation failed", { action: "admissions.exam.register" });
    }
    const actor = await requireUser().catch(() => null);
    if (actor) {
      const { writeAudit } = await import("@/lib/audit/log");
      await writeAudit({
        actorId: actor.id, action: "admissions.exam.register", entityType: "EntranceExamSchedule",
        entityId: result.schedule.id, after: { examId, applicationId, seatNumber: result.schedule.seatNumber },
      }).catch(() => undefined);
    }
    await notifyApplicant(result.app.applicantId, "application.exam_scheduled", {
      title: "Entrance exam scheduled",
      body: `${result.exam.name} on ${result.exam.examDate.toISOString().slice(0, 10)} at ${result.exam.venue}. Seat ${result.schedule.seatNumber ?? "TBA"}. Your admit card is in the Exam tab.`,
    });
    return { ok: true, data: { scheduleId: result.schedule.id, seatNumber: result.schedule.seatNumber, admitCardUrl } };
  } catch (err) { return fail(err); }
}

const releaseSchema = z.object({
  examId: z.string().min(1),
  scores: z.array(examScoreSchema).min(1).max(5000),
});

export async function releaseExamScores(input: unknown): Promise<ActionResult<{ released: number }>> {
  try {
    const data = releaseSchema.parse(input);
    const actor = await requireRole("ADMIN", "ADMISSIONS_OFFICER");
    await prisma.$transaction(async (tx) => {
      for (const s of data.scores) {
        const parts = [s.verbalScore, s.quantitativeScore, s.scienceScore, s.readingScore];
        const total = parts.every((p) => p !== undefined)
          ? parts.reduce((a, b) => a + (b ?? 0), 0)
          : s.totalScore;
        await tx.entranceExamScore.upsert({
          where: { applicationId_examId: { applicationId: s.applicationId, examId: data.examId } },
          update: {
            verbalScore: s.verbalScore ?? null, quantitativeScore: s.quantitativeScore ?? null,
            scienceScore: s.scienceScore ?? null, readingScore: s.readingScore ?? null,
            totalScore: total, percentile: s.percentile ?? null, releasedAt: new Date(), recordedById: actor.id,
          },
          create: {
            applicationId: s.applicationId, examId: data.examId,
            verbalScore: s.verbalScore ?? null, quantitativeScore: s.quantitativeScore ?? null,
            scienceScore: s.scienceScore ?? null, readingScore: s.readingScore ?? null,
            totalScore: total, percentile: s.percentile ?? null, releasedAt: new Date(), recordedById: actor.id,
          },
        });
        await tx.application.updateMany({
          where: { id: s.applicationId, status: "EXAM_SCHEDULED" },
          data: { status: "EXAM_COMPLETED" },
        });
      }
      await tx.entranceExam.update({ where: { id: data.examId }, data: { resultsReleasedAt: new Date() } });
    });
    const { writeAudit } = await import("@/lib/audit/log");
    await writeAudit({
      actorId: actor.id, action: "admissions.exam.scores.release", entityType: "EntranceExam",
      entityId: data.examId, after: { count: data.scores.length },
    }).catch(() => undefined);
    for (const s of data.scores) {
      const app = await prisma.application.findUnique({ where: { id: s.applicationId }, select: { applicantId: true } });
      if (app) {
        await notifyApplicant(app.applicantId, "application.exam_scheduled", {
          title: "Exam results released",
          body: "Your entrance exam results are now available in the Exam tab of your applicant portal.",
        }).catch(() => undefined);
      }
    }
    revalidateTag("admissions-yield", "max");
    return { ok: true, data: { released: data.scores.length } };
  } catch (err) { return fail(err); }
}

export async function recordExamAttendance(
  examId: string,
  applicationId: string,
  attended: boolean,
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN", "ADMISSIONS_OFFICER");
    const schedule = await prisma.entranceExamSchedule.findUniqueOrThrow({
      where: { examId_applicationId: { examId, applicationId } },
    });
    const updated = await withAudit(
      { action: "admissions.exam.attendance", entityType: "EntranceExamSchedule", roles: ["ADMIN", "ADMISSIONS_OFFICER"] },
      async (tx) => {
        const row = await tx.entranceExamSchedule.update({
          where: { id: schedule.id },
          data: attended ? { attended: true, noShow: false } : { attended: false, noShow: true },
          select: { id: true },
        });
        return { entityId: row.id, value: row };
      },
    );
    return { ok: true, data: updated };
  } catch (err) { return fail(err); }
}

/** Applicant-visible exam scores — only after resultsReleasedAt. */
export async function getExamScoresForApplicant(token: string): Promise<ActionResult<Record<string, unknown>[]>> {
  try {
    const applicant = await getApplicantByToken(token);
    if (!applicant) return { ok: false, error: { code: "UNAUTHORIZED", status: 401, message: "Invalid application link." } };
    const scores = await prisma.entranceExamScore.findMany({
      where: { application: { applicantId: applicant.id }, releasedAt: { not: null } },
      include: { exam: { select: { name: true, resultsReleasedAt: true, maxScore: true, passingScore: true } } },
    });
    return {
      ok: true,
      data: scores.filter((s) => s.exam.resultsReleasedAt).map((s) => ({
        examName: s.exam.name,
        verbalScore: s.verbalScore, quantitativeScore: s.quantitativeScore,
        scienceScore: s.scienceScore, readingScore: s.readingScore,
        totalScore: s.totalScore, maxScore: s.exam.maxScore,
        passed: s.totalScore >= s.exam.passingScore,
      })),
    } as ActionResult<Record<string, unknown>[]>;
  } catch (err) { return fail(err); }
}
