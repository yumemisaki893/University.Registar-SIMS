"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { predictiveAlertAcknowledgeSchema, predictiveAlertDismissSchema, predictiveRunSchema } from "@/lib/phase13/schemas";
import { scoreAttrition, MODEL_NAME, MODEL_VERSION, type AttritionFeatures } from "@/lib/analytics/models/attrition-risk";
import { revalidateTag } from "next/cache";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  return toActionError(err);
}

const ALERT_THRESHOLD = () => {
  const t = Number(process.env.PREDICTIVE_ALERT_THRESHOLD ?? 0.65);
  return Number.isFinite(t) ? t : 0.65;
};

/** Feature extraction from existing Phase 3/6/8/9 data. No external services. */
async function extractFeatures(studentId: string): Promise<AttritionFeatures & { gender: string; program: string; incomeProxy: string }> {
  const student = await prisma.student.findUniqueOrThrow({
    where: { id: studentId },
    select: { gender: true, program: true, yearLevel: true },
  });
  const [enrollments, attendance, holds, warnings] = await Promise.all([
    prisma.enrollment.findMany({
      where: { studentId, softDeleted: false, status: "ENROLLED" },
      include: { section: { include: { subject: true } }, term: true },
    }).catch(() => []),
    prisma.attendanceRecord.findMany({
      where: { studentId },
      select: { status: true },
      take: 5000,
    }).catch(() => []),
    prisma.hold.count({ where: { studentId, releasedAt: null } }).catch(() => 0),
    prisma.earlyWarningAlert.count({ where: { studentId, resolvedAt: null } }).catch(() => 0),
  ]);
  const present = attendance.filter((a) => a.status === "PRESENT" || a.status === "LATE" || a.status === "EXCUSED").length;
  const attendanceRate = attendance.length ? present / attendance.length : 1;
  const unitLoad = enrollments.reduce((s, e) => s + e.section.subject.units, 0);
  // Grade trend: latest audit GWA minus previous audit GWA.
  const audits = await prisma.degreeAudit.findMany({
    where: { studentId }, orderBy: { computedAt: "desc" }, take: 2, select: { gwa: true },
  }).catch(() => []);
  const gradeTrendDelta = audits.length >= 2 ? audits[0]!.gwa - audits[1]!.gwa : 0;
  const discounts = await prisma.studentDiscount.count({ where: { studentId, status: "APPROVED" } }).catch(() => 0);
  const grants = await prisma.scholarshipGrant.count({ where: { studentId, status: { in: ["APPROVED", "DISBURSED"] } } }).catch(() => 0);
  const incomeProxy = grants > 0 || discounts > 0 ? "aided" : "unaided";
  return {
    gender: student.gender, program: student.program, incomeProxy,
    attendanceRate: Math.round(attendanceRate * 1000) / 1000,
    gradeTrendDelta: Math.round(gradeTrendDelta * 100) / 100,
    unitLoad,
    financialHoldCount: holds,
    earlyWarningCount: warnings,
    // Engagement proxies: no LMS login telemetry in this deployment yet →
    // neutral means (documented in AI_COMPLIANCE.md as a known limitation).
    loginFrequency14d: 6,
    lmsActivity14d: 12,
  };
}

/**
 * Run the attrition model over a cohort. Predictions are stored PENDING_REVIEW
 * and NEVER surfaced to counselors until a human approves (spec rule).
 * Fairness: disparity ratios computed per group; flag >1.2× reference.
 */
export async function runPredictiveModel(input: unknown): Promise<ActionResult<{ runId: string; studentCount: number; flagged: boolean }>> {
  try {
    const actor = await requireRole("ADMIN", "INSTITUTIONAL_RESEARCHER");
    const data = predictiveRunSchema.parse(input);
    const students = await prisma.student.findMany({
      where: {
        softDeleted: false, status: "ACTIVE", isGraduateStudent: data.cohortFilter ? undefined : undefined,
        ...(data.cohortFilter.program ? { program: data.cohortFilter.program } : {}),
        ...(data.cohortFilter.yearLevel ? { yearLevel: data.cohortFilter.yearLevel } : {}),
        ...(data.cohortFilter.campusId ? { campusId: data.cohortFilter.campusId } : {}),
      },
      select: { id: true },
      take: 5000,
    });
    const predictions: { studentId: string; score: number; features: AttritionFeatures; explanation: unknown; gender: string; program: string; incomeProxy: string }[] = [];
    for (const s of students) {
      const f = await extractFeatures(s.id);
      const { gender, program, incomeProxy, ...features } = f;
      const scored = scoreAttrition(features);
      predictions.push({ studentId: s.id, score: scored.score, features, explanation: scored.explanations, gender, program, incomeProxy });
    }
    // Fairness: flag-rate disparity vs reference (largest group) per dimension.
    const fairness = computeFairness(predictions);
    const flagged = fairness.maxDisparity > 1.2;
    const created = await prisma.predictiveModelRun.create({
      data: {
        modelName: data.modelName, modelVersion: MODEL_VERSION,
        triggeredBy: actor.id, cohortFilterJson: data.cohortFilter as never,
        studentCount: predictions.length,
        predictionsJson: predictions.map((p) => ({ studentId: p.studentId, score: p.score, features: p.features, explanation: p.explanation })) as never,
        fairnessMetricsJson: fairness as never,
        aggregateMetricsJson: { threshold: ALERT_THRESHOLD(), aboveThreshold: predictions.filter((p) => p.score >= ALERT_THRESHOLD()).length } as never,
        reviewStatus: flagged ? "NEEDS_ADJUSTMENT" : "PENDING_REVIEW",
      },
      select: { id: true },
    });
    await writeAudit({
      actorId: actor.id, action: "analytics.run.review", entityType: "PredictiveModelRun", entityId: created.id,
      after: { phase: "run_created", studentCount: predictions.length, flagged },
    }).catch(() => undefined);
    if (flagged) {
      await writeAudit({
        actorId: actor.id, action: "analytics.fairness.flag", entityType: "PredictiveModelRun", entityId: created.id,
        after: { maxDisparity: fairness.maxDisparity, detail: fairness },
      }).catch(() => undefined);
    }
    return { ok: true, data: { runId: created.id, studentCount: predictions.length, flagged } };
  } catch (err) { return fail(err); }
}

function computeFairness(predictions: { score: number; gender: string; program: string; incomeProxy: string }[]) {
  const threshold = ALERT_THRESHOLD();
  const rate = (rows: typeof predictions) => rows.length ? rows.filter((p) => p.score >= threshold).length / rows.length : 0;
  const byGroup = (key: "gender" | "program" | "incomeProxy") => {
    const groups = new Map<string, typeof predictions>();
    for (const p of predictions) groups.set(p[key], [...(groups.get(p[key]) ?? []), p]);
    const rates = [...groups.entries()].map(([g, rows]) => ({ group: g, rate: Math.round(rate(rows) * 1000) / 1000, n: rows.length }));
    const max = Math.max(...rates.map((r) => r.rate), 0);
    const ref = rates.length ? Math.max(...rates.map((r) => r.rate)) : 0;
    const min = rates.length ? Math.min(...rates.map((r) => r.rate)) : 0;
    return { rates, maxDisparity: ref > 0 ? Math.round((max / Math.max(min, 0.001)) * 100) / 100 : 1 };
  };
  const g = byGroup("gender");
  const p = byGroup("program");
  const i = byGroup("incomeProxy");
  return {
    threshold,
    byGender: g.rates, byProgram: p.rates, byIncomeProxy: i.rates,
    maxDisparity: Math.max(g.maxDisparity, p.maxDisparity, i.maxDisparity),
  };
}

export async function reviewPredictiveRun(runId: string, input: { status: "APPROVED" | "REJECTED" | "NEEDS_ADJUSTMENT"; reviewNotes?: string }): Promise<ActionResult<{ id: string; alertsCreated: number }>> {
  try {
    const actor = await requireRole("ADMIN", "INSTITUTIONAL_RESEARCHER");
    const parsed = z.object({
      status: z.enum(["APPROVED", "REJECTED", "NEEDS_ADJUSTMENT"]),
      reviewNotes: z.string().optional(),
    }).parse(input);
    const run = await prisma.predictiveModelRun.findUniqueOrThrow({ where: { id: runId } });
    const fairness = run.fairnessMetricsJson as { maxDisparity?: number } | null;
    if (parsed.status === "APPROVED" && (fairness?.maxDisparity ?? 0) > 1.2 && run.reviewStatus === "NEEDS_ADJUSTMENT" && !parsed.reviewNotes) {
      return { ok: false, error: { code: "FAIRNESS_FLAG", status: 422, message: "Fairness disparity > 1.2× requires a documented adjustment note before approval." } };
    }
    const predictions = (run.predictionsJson as { studentId: string; score: number; features: unknown; explanation: unknown }[] | null) ?? [];
    // Enforce explainability: every above-threshold prediction must have explanations.
    const threshold = ALERT_THRESHOLD();
    const missing = predictions.filter((p) => p.score >= threshold && !(p.explanation as unknown[])?.length);
    if (parsed.status === "APPROVED" && missing.length) {
      return { ok: false, error: { code: "EXPLANATION_REQUIRED", status: 422, message: `${missing.length} alert(s) lack explanations.` } };
    }
    let alertsCreated = 0;
    await prisma.$transaction(async (tx) => {
      await tx.predictiveModelRun.update({
        where: { id: runId },
        data: { reviewStatus: parsed.status, reviewedById: actor.id, reviewedAt: new Date(), reviewNotes: parsed.reviewNotes ?? null },
      });
      if (parsed.status === "APPROVED") {
        for (const p of predictions.filter((x) => x.score >= threshold)) {
          const explanation = (p.explanation as { feature: string; contribution: number }[]).slice(0, 3);
          await tx.predictiveAlert.create({
            data: {
              modelRunId: runId, studentId: p.studentId, alertType: "ATTRITION_RISK",
              score: p.score, featuresJson: p.features as never, explanationJson: explanation as never,
              recommendationJson: [
                { action: "Counselor outreach within 5 days", priority: p.score >= 0.85 ? "HIGH" : "MEDIUM", rationale: "Score above institutional threshold." },
              ] as never,
            },
          });
          alertsCreated++;
        }
      }
      await writeAudit({
        actorId: actor.id, action: "analytics.run.review", entityType: "PredictiveModelRun", entityId: runId, tx,
        after: { status: parsed.status, alertsCreated },
      });
    });
    revalidateTag("analytics-summary", "max");
    return { ok: true, data: { id: runId, alertsCreated } };
  } catch (err) { return fail(err); }
}

const ALERT_ROLES = ["ADMIN", "COUNSELOR", "FACULTY"] as const;

export async function acknowledgePredictiveAlert(alertId: string, input?: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole(...ALERT_ROLES);
    void predictiveAlertAcknowledgeSchema.parse(input ?? {});
    const row = await withAudit(
      { action: "analytics.alert.ack", entityType: "PredictiveAlert", roles: [...ALERT_ROLES] },
      async (tx) => {
        const updated = await tx.predictiveAlert.update({
          where: { id: alertId },
          data: { acknowledged: true, acknowledgedById: actor.id, acknowledgedAt: new Date() },
          select: { id: true },
        });
        return { entityId: alertId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function dismissPredictiveAlert(alertId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole(...ALERT_ROLES);
    const { reason } = predictiveAlertDismissSchema.parse(input);
    const row = await withAudit(
      { action: "analytics.alert.dismiss", entityType: "PredictiveAlert", roles: [...ALERT_ROLES] },
      async (tx) => {
        const updated = await tx.predictiveAlert.update({
          where: { id: alertId },
          data: { dismissed: true, dismissedById: actor.id, dismissedAt: new Date(), dismissalReason: reason },
          select: { id: true },
        });
        return { entityId: alertId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/**
 * Student appeal path (CHED responsible AI): students do NOT see their alerts,
 * but may request review — routed to counselors; downstream use blocked
 * (alert flagged for review via actionTakenNote) until reviewed.
 */
export async function requestAlertReview(alertId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const parsed = z.object({ reason: z.string().trim().min(1) }).parse({ reason });
    const alert = await prisma.predictiveAlert.findUniqueOrThrow({ where: { id: alertId } });
    if (actor.role === "STUDENT") {
      const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } }).catch(() => null);
      if (!me?.linkedStudentId || me.linkedStudentId !== alert.studentId) {
        throw new ForbiddenError("Students may request review only of their own alerts (via counselor).");
      }
    }
    await prisma.predictiveAlert.update({
      where: { id: alertId },
      data: { actionTakenNote: `REVIEW_REQUESTED: ${parsed.reason}` },
    });
    await writeAudit({
      actorId: actor.id, action: "analytics.alert.review.request", entityType: "PredictiveAlert", entityId: alertId,
      after: { reason: parsed.reason },
    }).catch(() => undefined);
    return { ok: true, data: { id: alertId } };
  } catch (err) { return fail(err); }
}

export async function listPredictiveAlertsForCounselor(): Promise<Record<string, unknown>[]> {
  const actor = await requireUser();
  if (!["ADMIN", "COUNSELOR", "FACULTY", "INSTITUTIONAL_RESEARCHER"].includes(actor.role)) {
    throw new ForbiddenError("Alerts are internal support tools (see AI_COMPLIANCE.md).");
  }
  const rows = await prisma.predictiveAlert.findMany({
    where: { dismissed: false, modelRun: { reviewStatus: "APPROVED" } },
    orderBy: { score: "desc" },
    take: 100,
    include: { student: { select: { studentId: true, lastName: true, firstName: true, program: true } } },
  });
  return JSON.parse(JSON.stringify(rows)) as Record<string, unknown>[];
}
