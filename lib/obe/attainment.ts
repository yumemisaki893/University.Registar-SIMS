import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { gradePassed } from "@/lib/enrollment/conflicts";

export type OutcomeMapping = { courseOutcome: string; programOutcomes: string[] };

/** Phase 3 inferred computation (kept for dashboard legacy + fallback marking). */
export function computeAttainmentFromCompletions(
  completions: { code: string; grade: string | null; outcomeMappingsJson: unknown }[],
): { programOutcome: string; courses: { code: string; grade: string | null; mapped: boolean }[]; attainmentRatio: number }[] {
  const byPo = new Map<string, { courses: { code: string; grade: string | null; mapped: boolean }[]; passed: number; total: number }>();
  for (const c of completions) {
    const mappings = (Array.isArray(c.outcomeMappingsJson) ? c.outcomeMappingsJson : []) as OutcomeMapping[];
    const allPos = new Set(mappings.flatMap((m) => m.programOutcomes ?? []));
    for (const po of allPos) {
      const entry = byPo.get(po) ?? { courses: [], passed: 0, total: 0 };
      entry.courses.push({ code: c.code, grade: c.grade, mapped: true });
      entry.total += 1;
      if (gradePassed(c.grade)) entry.passed += 1;
      byPo.set(po, entry);
    }
  }
  return [...byPo.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([programOutcome, e]) => ({
      programOutcome,
      courses: e.courses,
      attainmentRatio: e.total === 0 ? 0 : e.passed / e.total,
    }));
}

export type AssessedProgramOutcome = {
  programOutcome: { code: string; description: string };
  attainmentRatio: number; // 0..1
  inferred: boolean;
  contributingCourses: {
    subjectCode: string;
    units: number;
    courseOutcomeAttainment: number; // 0..1 (weighted assessment attainment, or inferred pass=1/fail=0)
    grade: string | null;
  }[];
  lastUpdatedAt: string;
};

/**
 * Assessed attainment formula (documented choice):
 *  1. Per course outcome (CO): attainment = Σ((rawScore/maxScore) × weightPercent) / Σ(weightPercent)
 *     over assessments mapped to that CO. If a CO has no assessment data, fall back to the
 *     inferred value (passing grade = 1, else 0) and mark the program outcome `inferred: true`.
 *  2. Per COURSE: courseOutcomeAttainment per CO as above.
 *  3. Per program outcome (PO): ratio = Σ(CO-attainment(combined per course) × courseUnits)
 *     / Σ(courseUnits over contributing courses), capped at [0,1]. A course contributing to a PO
 *     through multiple COs uses the mean of its mapped CO attainments for that PO.
 * Grade affects only the inferred fallback (assessed scores are the evidence).
 */
export function computeAssessedAttainment(
  enrollments: {
    subjectCode: string;
    units: number;
    grade: string | null;
    outcomeMappingsJson: unknown;
    assessments: { outcomeCodes: string[]; scoreRatio: number; weightPercent: number }[];
    completedAt: Date;
  }[],
  poDescriptions: Map<string, string>,
): AssessedProgramOutcome[] {
  const byPo = new Map<string, { weightedSum: number; unitSum: number; courses: AssessedProgramOutcome["contributingCourses"]; inferred: boolean; lastUpdatedAt: Date }>();

  for (const e of enrollments) {
    const mappings = (Array.isArray(e.outcomeMappingsJson) ? e.outcomeMappingsJson : []) as OutcomeMapping[];
    // Per-CO attainment for this course.
    const perCo = new Map<string, { value: number; inferred: boolean }>();
    for (const m of mappings) {
      const relevant = e.assessments.filter((a) => a.outcomeCodes.includes(m.courseOutcome));
      if (relevant.length > 0) {
        const wSum = relevant.reduce((s, a) => s + a.weightPercent, 0);
        const value = wSum > 0 ? relevant.reduce((s, a) => s + a.scoreRatio * a.weightPercent, 0) / wSum : 0;
        perCo.set(m.courseOutcome, { value: Math.min(1, Math.max(0, value)), inferred: false });
      } else {
        perCo.set(m.courseOutcome, { value: gradePassed(e.grade) ? 1 : 0, inferred: true });
      }
    }
    // Roll COs up to POs (mean across COs mapping to the same PO within this course).
    const poValues = new Map<string, { sum: number; n: number; inferred: boolean }>();
    for (const m of mappings) {
      const co = perCo.get(m.courseOutcome)!;
      for (const po of m.programOutcomes) {
        const cur = poValues.get(po) ?? { sum: 0, n: 0, inferred: false };
        cur.sum += co.value;
        cur.n += 1;
        cur.inferred = cur.inferred || co.inferred;
        poValues.set(po, cur);
      }
    }
    for (const [po, v] of poValues) {
      const attainment = v.n === 0 ? 0 : v.sum / v.n;
      const entry = byPo.get(po) ?? { weightedSum: 0, unitSum: 0, courses: [], inferred: true, lastUpdatedAt: e.completedAt };
      entry.weightedSum += attainment * e.units;
      entry.unitSum += e.units;
      entry.courses.push({ subjectCode: e.subjectCode, units: e.units, courseOutcomeAttainment: attainment, grade: e.grade });
      entry.inferred = entry.inferred && v.inferred;
      if (e.completedAt > entry.lastUpdatedAt) entry.lastUpdatedAt = e.completedAt;
      byPo.set(po, entry);
    }
  }

  return [...byPo.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, e]) => ({
      programOutcome: { code, description: poDescriptions.get(code) ?? code },
      attainmentRatio: e.unitSum === 0 ? 0 : Math.min(1, Math.max(0, e.weightedSum / e.unitSum)),
      inferred: e.inferred,
      contributingCourses: e.courses,
      lastUpdatedAt: e.lastUpdatedAt.toISOString(),
    }));
}

async function fetchAssessedInputs(studentId: string) {
  const rows = await prisma.enrollment.findMany({
    where: { studentId, status: "COMPLETED", gradeApproved: true, softDeleted: false },
    include: {
      section: {
        include: {
          subject: true,
          assessments: { include: { scores: { where: { studentId } } } },
        },
      },
    },
  });
  const pos = await prisma.programOutcome.findMany({ select: { code: true, label: true, description: true } });
  const descByCode = new Map(pos.map((p) => [p.code, p.description ?? p.label]));
  return {
    inputs: rows.map((r) => ({
      subjectCode: r.section.subject.code,
      units: r.section.subject.units,
      grade: r.grade,
      outcomeMappingsJson: r.section.subject.outcomeMappingsJson,
      completedAt: r.updatedAt,
      assessments: r.section.assessments.flatMap((a) => {
        const score = a.scores[0];
        if (!score || score.rawScore === null || a.maxScore <= 0) return [];
        return [{
          outcomeCodes: (Array.isArray(a.outcomeMappingsJson) ? a.outcomeMappingsJson : []) as string[],
          scoreRatio: score.rawScore / a.maxScore,
          weightPercent: a.weightPercent,
        }];
      }),
    })),
    descByCode,
  };
}

/** Assessed attainment for one student (cached per student). */
export async function computeOutcomeAttainment(studentId: string): Promise<AssessedProgramOutcome[]> {
  return computeOutcomeAttainmentCached(studentId);
}

async function computeOutcomeAttainmentCached(studentId: string): Promise<AssessedProgramOutcome[]> {
  "use cache";
  cacheTag("obe-attainment", `obe-attainment-student-${studentId}`);
  cacheLife("hours");
  const { inputs, descByCode } = await fetchAssessedInputs(studentId);
  return computeAssessedAttainment(inputs, descByCode);
}

export type OutcomeAttainmentSummary = {
  averageRatio: number;
  studentsMeasured: number;
  outcomesMeasured: number;
};

/** Dashboard aggregate over assessed attainment across all measured students. */
export async function getOutcomeAttainmentSummary(): Promise<OutcomeAttainmentSummary> {
  "use cache";
  cacheTag("obe-attainment");
  cacheLife("hours");

  const completed = await prisma.enrollment.findMany({
    where: { status: "COMPLETED", gradeApproved: true, softDeleted: false },
    select: { studentId: true },
    distinct: ["studentId"],
  });
  let sum = 0;
  let ratios = 0;
  let outcomes = 0;
  for (const { studentId } of completed) {
    const { inputs, descByCode } = await fetchAssessedInputs(studentId);
    const attainment = computeAssessedAttainment(inputs, descByCode);
    outcomes += attainment.length;
    for (const a of attainment) {
      sum += a.attainmentRatio;
      ratios += 1;
    }
  }
  return {
    averageRatio: ratios === 0 ? 0 : sum / ratios,
    studentsMeasured: completed.length,
    outcomesMeasured: outcomes,
  };
}
