"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { examResultSchema, licensureExamAttemptSchema, licensureProgramSchema } from "@/lib/continuing/schemas";
import { PRC_ROLES, type ActionResult } from "@/lib/continuing/shared";
import { notifyStudent } from "@/lib/notifications/send";
import { revalidateTag } from "next/cache";

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  if (err && typeof err === "object" && "code" in err && "status" in err) {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  return toActionError(err);
}

function coded(code: string, status: number, message: string): Error {
  const e = new Error(message);
  Object.assign(e, { code, status });
  return e;
}

export async function createLicensureProgram(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = licensureProgramSchema.parse(input);
    const row = await withAudit(
      { action: "licensure.program.create", entityType: "LicensureProgram", roles: [...PRC_ROLES] },
      async (tx) => {
        const created = await tx.licensureProgram.create({
          data: {
            program: data.program, prcExamName: data.prcExamName, prcBoard: data.prcBoard,
            licenseAbbreviation: data.licenseAbbreviation, examFrequency: data.examFrequency,
            typicalExamMonthsJson: data.typicalExamMonthsJson as never,
            reviewProviderIdsJson: (data.reviewProviderIdsJson ?? null) as never,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("board-performance", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function createLicensureExamAttempt(studentId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = licensureExamAttemptSchema.parse(input);
    const actor = await requireUser();
    const isSelf = await prisma.student.findUnique({ where: { id: studentId }, select: { linkedUser: { select: { id: true } } } })
      .then((s) => s?.linkedUser?.id === actor.id).catch(() => false);
    const isStaff = (PRC_ROLES as readonly string[]).includes(actor.role);
    if (!isSelf && !isStaff) throw new ForbiddenError("Exam attempts are created by the student or PRC liaison.");
    const row = await withAudit(
      { action: "licensure.attempt.create", entityType: "LicensureExamAttempt", roles: [...PRC_ROLES, "STUDENT", "ADMIN"] },
      async (tx) => {
        await tx.student.findUniqueOrThrow({ where: { id: studentId } });
        await tx.licensureProgram.findUniqueOrThrow({ where: { id: data.licensureProgramId } });
        const created = await tx.licensureExamAttempt.create({
          data: {
            studentId, licensureProgramId: data.licensureProgramId,
            examDate: data.examDate, examVenue: data.examVenue ?? null,
            isFirstTimeTaker: data.isFirstTimeTaker,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    await notifyStudent(studentId, {
      type: "licensure.exam.scheduled",
      title: "Licensure exam attempt scheduled",
      body: `Exam scheduled for ${data.examDate.toISOString().slice(0, 10)}.`,
      linkUrl: "/my-ce/licensure",
    }).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/**
 * Record an official exam result. PASSED requires a license number
 * (LICENSE_NUMBER_REQUIRED). Results are never altered silently: recording
 * writes before/after snapshots via withAudit loadBefore.
 */
export async function recordExamResult(attemptId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = examResultSchema.parse(input);
    if (data.result === "PASSED" && !data.licenseNumber?.trim()) {
      return { ok: false, error: { code: "LICENSE_NUMBER_REQUIRED", status: 422, message: "licenseNumber is required when result is PASSED." } };
    }
    const row = await withAudit(
      {
        action: "licensure.result.record",
        entityType: "LicensureExamAttempt",
        roles: [...PRC_ROLES],
        loadBefore: async () => prisma.licensureExamAttempt.findUnique({
          where: { id: attemptId },
          select: { result: true, overallRating: true, licenseNumber: true },
        }).catch(() => null),
      },
      async (tx) => {
        const updated = await tx.licensureExamAttempt.update({
          where: { id: attemptId },
          data: {
            result: data.result,
            overallRating: data.overallRating ?? null,
            passingScore: data.passingScore ?? null,
            ratingBreakdownJson: (data.ratingBreakdownJson ?? null) as never,
            licenseNumber: data.licenseNumber ?? null,
            licenseIssuedAt: data.licenseIssuedAt ?? null,
            licenseExpiresAt: data.licenseExpiresAt ?? null,
            prcRegistrationDate: data.prcRegistrationDate ?? null,
            remarks: data.remarks ?? null,
            resultReleasedAt: new Date(),
          },
          select: { id: true, studentId: true, result: true },
        });
        return { entityId: attemptId, value: { id: updated.id } };
      },
    );
    revalidateTag("board-performance", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function notifyPassers(licensureProgramId: string, examDateInput: string | Date): Promise<ActionResult<{ notified: number }>> {
  try {
    await requireRole(...PRC_ROLES);
    const examDate = z.coerce.date().parse(examDateInput);
    const passers = await prisma.licensureExamAttempt.findMany({
      where: { licensureProgramId, result: "PASSED", examDate: { gte: new Date(examDate.getTime() - 86400000), lte: new Date(examDate.getTime() + 86400000) } },
      select: { studentId: true, licenseNumber: true },
    });
    let notified = 0;
    for (const p of passers) {
      await notifyStudent(p.studentId, {
        type: "licensure.passers.announced",
        title: "Congratulations — you passed your licensure examination!",
        body: `License number: ${p.licenseNumber ?? "see PRC portal"}. Your license details are in your licensure record.`,
        linkUrl: "/my-ce/licensure",
      }).then((r) => { if (r) notified++; }).catch(() => undefined);
    }
    await writeAudit({
      actorId: (await requireUser()).id,
      action: "licensure.passers.notify",
      entityType: "LicensureProgram",
      entityId: licensureProgramId,
      after: { notified, examDate: examDate.toISOString() },
    }).catch(() => undefined);
    return { ok: true, data: { notified } };
  } catch (err) { return fail(err); }
}

/** Pure board-performance computation (also used by cached report pages). */
export async function getProgramBoardPerformance(licensureProgramId: string, academicYear?: string): Promise<Record<string, unknown>> {
  const attempts = await prisma.licensureExamAttempt.findMany({
    where: {
      licensureProgramId,
      result: { in: ["PASSED", "FAILED", "CONDITIONAL"] },
      ...(academicYear ? { examDate: { gte: new Date(`${academicYear}-01-01`), lte: new Date(`${academicYear}-12-31`) } } : {}),
    },
    orderBy: { overallRating: "desc" },
    select: { result: true, overallRating: true, isFirstTimeTaker: true, studentId: true },
  });
  const total = attempts.length;
  const passed = attempts.filter((a) => a.result === "PASSED");
  const ft = attempts.filter((a) => a.isFirstTimeTaker);
  const rt = attempts.filter((a) => !a.isFirstTimeTaker);
  const rate = (list: typeof attempts) => (list.length ? Math.round((list.filter((a) => a.result === "PASSED").length / list.length) * 10000) / 100 : null);
  const topnotchers = attempts
    .filter((a) => a.result === "PASSED" && a.overallRating !== null)
    .slice(0, 10)
    .map((a) => ({ studentId: a.studentId, overallRating: a.overallRating }));
  return {
    licensureProgramId,
    academicYear: academicYear ?? "all",
    attempts: total,
    passed: passed.length,
    passingRate: rate(attempts),
    firstTimeTakers: { attempts: ft.length, passingRate: rate(ft) },
    repeaters: { attempts: rt.length, passingRate: rate(rt) },
    topnotchers,
  };
}
