"use server";

import { z } from "zod";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { notify, notifyStudent } from "@/lib/notifications/send";
import { evaluateStudentRisk, type EvaluatorInput } from "@/lib/warnings/evaluator";
import { effectiveMinAttendance } from "@/lib/attendance/defaults";
import { summarizeAttendance } from "@/lib/attendance/compliance";
import { weightedPercent } from "@/lib/faculty/transmutation";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  return toActionError(err);
}

async function gatherEvaluatorInput(studentId: string, termId: string): Promise<EvaluatorInput> {
  const activeTerm = await prisma.term.findUniqueOrThrow({ where: { id: termId } });
  const enrollments = await prisma.enrollment.findMany({
    where: { studentId, termId, softDeleted: false, status: { in: ["ENROLLED", "COMPLETED", "PENDING"] } },
    include: { section: { include: { subject: true, assessments: { include: { scores: { where: { studentId } } } } } } },
  });
  const previousTerm = await prisma.enrollment.findMany({
    where: { studentId, gradeApproved: true, grade: { not: null }, NOT: { termId } },
    include: { section: { include: { subject: true, term: true } } },
  });
  const prevByTerm = new Map<string, { sum: number; units: number }>();
  for (const e of previousTerm) {
    const n = e.grade ? Number(e.grade) : NaN;
    if (Number.isNaN(n)) continue;
    const cell = prevByTerm.get(e.termId) ?? { sum: 0, units: 0 };
    cell.sum += n * e.section.subject.units;
    cell.units += e.section.subject.units;
    prevByTerm.set(e.termId, cell);
  }
  const prevAvgCell = [...prevByTerm.values()].sort((a, b) => b.units - a.units)[0];
  const previousTermAverage = prevAvgCell && prevAvgCell.units > 0 ? prevAvgCell.sum / prevAvgCell.units : null;

  const attendanceInputs: EvaluatorInput["attendance"] = [];
  for (const e of enrollments) {
    const records = await prisma.attendanceRecord.findMany({
      where: { studentId, session: { sectionId: e.sectionId, deletedAt: null } },
      select: { status: true },
    });
    const cohort = await prisma.attendanceRecord.findMany({
      where: { session: { sectionId: e.sectionId, deletedAt: null } },
      select: { studentId: true, status: true },
    });
    const cohortByStudent = new Map<string, string[]>();
    for (const r of cohort) cohortByStudent.set(r.studentId, [...(cohortByStudent.get(r.studentId) ?? []), r.status]);
    const cohortPercents = [...cohortByStudent.values()].map((ss) => summarizeAttendance(ss).percent).filter((p): p is number => p !== null);
    const cohortAvg = cohortPercents.length ? Number((cohortPercents.reduce((s, n) => s + n, 0) / cohortPercents.length).toFixed(1)) : null;
    attendanceInputs.push({
      subjectCode: e.section.subject.code,
      percent: summarizeAttendance(records.map((r) => r.status)).percent,
      minimumPercent: effectiveMinAttendance(e.section.subject),
      cohortAveragePercent: cohortAvg,
    });
  }

  const currentTermGrades = enrollments.map((e) => {
    const scores = new Map<string, number | null>();
    for (const a of e.section.assessments) scores.set(a.id, a.scores[0]?.rawScore ?? null);
    const percent = weightedPercent(
      e.section.assessments.map((a) => ({ assessmentId: a.id, maxScore: a.maxScore, weightPercent: a.weightPercent })),
      scores,
    );
    // Convert % to CHED numeric approx via existing grade if present else percent-band inverse is overkill: use stored grade if approved else percent-derived band.
    const stored = e.grade ? Number(e.grade) : NaN;
    const computedGrade = !Number.isNaN(stored) ? stored : percent === null ? null : percent >= 97 ? 1 : percent >= 94 ? 1.25 : percent >= 91 ? 1.5 : percent >= 88 ? 1.75 : percent >= 85 ? 2 : percent >= 82 ? 2.25 : percent >= 79 ? 2.5 : percent >= 76 ? 2.75 : percent >= 75 ? 3 : 5;
    return { subjectCode: e.section.subject.code, computedGrade };
  });

  const [balanceAgg, overdueCount, sanctions, lastScore, thresholdCfg] = await Promise.all([
    prisma.feeAssessment.aggregate({ where: { studentId, balance: { gt: 0 } }, _sum: { balance: true } }),
    prisma.installment.count({ where: { assessment: { studentId }, dueDate: { lt: new Date() }, status: { in: ["PENDING", "PARTIALLY_PAID"] } } }),
    prisma.disciplinarySanction.findMany({
      where: { status: "ACTIVE", case: { incident: { studentId } } },
      select: { sanctionType: true },
    }),
    prisma.assessmentScore.findFirst({ where: { studentId }, orderBy: { recordedAt: "desc" }, select: { recordedAt: true } }),
    prisma.financialHoldConfig.findFirst({ where: { trigger: "BALANCE_THRESHOLD", isActive: true } }),
  ]);

  const totalUnits = enrollments.reduce((s, e) => s + e.section.subject.units, 0);
  return {
    attendance: attendanceInputs,
    currentTermGrades,
    previousTermAverage: previousTermAverage !== null ? Number(previousTermAverage.toFixed(2)) : null,
    balance: (balanceAgg._sum.balance ?? 0).toString(),
    balanceThreshold: thresholdCfg?.thresholdAmount?.toFixed(2) ?? "5000.00",
    hasOverdueInstallment: overdueCount > 0,
    activeSanctions: sanctions.map((s) => s.sanctionType),
    enrolledUnits: totalUnits,
    normalLoadUnits: 21,
    daysSinceLastEngagement: lastScore ? Math.floor((Date.now() - lastScore.recordedAt.getTime()) / 86400000) : enrollments.length ? Math.floor((Date.now() - activeTerm.startDate.getTime()) / 86400000) : null,
    enrolledInActiveTerm: enrollments.length > 0,
  };
}

/** Evaluate + persist new alerts (deduped against open alerts of same category). Returns created alerts. */
export async function evaluateStudentAlerts(studentId: string, termId: string): Promise<ActionResult<{ created: number }>> {
  try {
    await requireRole("ADMIN", "REGISTRAR", "COUNSELOR");
    const input = await gatherEvaluatorInput(studentId, termId);
    const alerts = evaluateStudentRisk(input);
    const open = await prisma.earlyWarningAlert.findMany({ where: { studentId, termId, resolvedAt: null }, select: { category: true } });
    const openCats = new Set(open.map((o) => o.category));
    let created = 0;
    const actor = await requireUser();
    for (const alert of alerts) {
      if (openCats.has(alert.category)) continue;
      await prisma.$transaction(async (tx) => {
        const row = await tx.earlyWarningAlert.create({
          data: {
            studentId,
            termId,
            category: alert.category,
            severity: alert.severity,
            rationale: alert.rationale,
            dataSnapshotJson: alert.dataSnapshot as never,
          },
          select: { id: true },
        });
        await writeAudit({
          actorId: actor.id,
          action: "warning.raised",
          entityType: "EarlyWarningAlert",
          entityId: row.id,
          after: { category: alert.category, severity: alert.severity, studentId, termId },
          tx,
        });
      });
      created += 1;
      if (alert.severity === "HIGH" || alert.severity === "CRITICAL") {
        const student = await prisma.student.findUnique({ where: { id: studentId }, select: { adviserId: true } });
        const recipients = await prisma.user.findMany({ where: { role: { in: ["COUNSELOR", "ADMIN"] } }, select: { id: true } });
        if (student?.adviserId) {
          const adviser = await prisma.faculty.findUnique({ where: { id: student.adviserId }, select: { userId: true } });
          if (adviser?.userId) recipients.push({ id: adviser.userId });
        }
        for (const r of recipients) {
          await notify({
            recipientId: r.id,
            type: "warning.raised",
            title: `${alert.severity} alert: ${alert.category.replace(/_/g, " ")}`,
            body: alert.rationale,
            linkUrl: `/counselor/students/${studentId}`,
          }).catch(() => undefined);
        }
      }
    }
    if (created > 0) revalidateTag("warning-summary", "max");
    return { ok: true, data: { created } };
  } catch (err) {
    return fail(err);
  }
}

export async function evaluateAllActiveTerm(): Promise<ActionResult<{ students: number; created: number }>> {
  try {
    await requireRole("ADMIN", "COUNSELOR");
    const term = await prisma.term.findFirst({ where: { active: true } });
    if (!term) return { ok: true, data: { students: 0, created: 0 } };
    const students = await prisma.student.findMany({
      where: { softDeleted: false, enrollments: { some: { termId: term.id, softDeleted: false } } },
      select: { id: true },
      take: 2000,
    });
    let created = 0;
    for (const s of students) {
      const r = await evaluateStudentAlerts(s.id, term.id).catch(() => null);
      if (r?.ok) created += r.data.created;
    }
    return { ok: true, data: { students: students.length, created } };
  } catch (err) {
    return fail(err);
  }
}

export async function resolveAlert(alertId: string, input: { resolutionNote: string; interventionId?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN", "COUNSELOR");
    const parsed = z.object({ resolutionNote: z.string().trim().min(1), interventionId: z.string().optional() }).parse(input);
    const before = await prisma.earlyWarningAlert.findUniqueOrThrow({ where: { id: alertId } });
    await withAudit(
      { action: "warning.resolve", entityType: "EarlyWarningAlert", roles: ["ADMIN", "COUNSELOR"], loadBefore: async () => before },
      async (tx, actor) => {
        await tx.earlyWarningAlert.update({
          where: { id: alertId },
          data: { resolvedAt: new Date(), resolvedById: actor.id, resolutionNote: parsed.resolutionNote, interventionId: parsed.interventionId ?? null },
        });
        return { entityId: alertId, value: { id: alertId } };
      },
    );
    revalidateTag("warning-summary", "max");
    return { ok: true, data: { id: alertId } };
  } catch (err) {
    return fail(err);
  }
}

export async function logIntervention(
  studentId: string,
  type: string,
  notes?: string,
  scheduledAt?: string,
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("ADMIN", "COUNSELOR");
    const parsed = z.object({
      type: z.enum(["ADVISER_MEETING", "PARENT_CONFERENCE", "COUNSELING", "TUTORING", "REFERRAL", "FOLLOW_UP", "OTHER"]),
      notes: z.string().trim().optional(),
      scheduledAt: z.coerce.date().optional(),
    }).parse({ type, notes, scheduledAt });
    const result = await withAudit(
      { action: "intervention.create", entityType: "InterventionRecord", roles: ["ADMIN", "COUNSELOR"] },
      async (tx) => {
        const row = await tx.interventionRecord.create({
          data: { studentId, type: parsed.type, initiatedById: actor.id, notes: parsed.notes ?? null, scheduledAt: parsed.scheduledAt ?? null },
          select: { id: true },
        });
        return { entityId: row.id, value: { id: row.id } };
      },
    );
    await notifyStudent(studentId, {
      type: "intervention.created",
      title: "Support intervention scheduled",
      body: `${parsed.type.replace(/_/g, " ")} intervention logged by your adviser/counselor.`,
      linkUrl: "/my-degree",
    }).catch(() => undefined);
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function linkIntervention(alertId: string, interventionId: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN", "COUNSELOR");
    const before = await prisma.earlyWarningAlert.findUniqueOrThrow({ where: { id: alertId } });
    await withAudit(
      { action: "intervention.link", entityType: "EarlyWarningAlert", roles: ["ADMIN", "COUNSELOR"], loadBefore: async () => before },
      async (tx) => {
        await tx.earlyWarningAlert.update({ where: { id: alertId }, data: { interventionId } });
        return { entityId: alertId, value: { id: alertId } };
      },
    );
    return { ok: true, data: { id: alertId } };
  } catch (err) {
    return fail(err);
  }
}
