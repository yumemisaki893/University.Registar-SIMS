import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { computeOutcomeAttainment } from "@/lib/obe/attainment";

export type EnrollmentSummary = {
  termCode: string | null;
  byProgramYear: { program: string; yearLevel: number; students: number; enrollments: number }[];
};

/** Cached enrollment summary (tag: enrollment-summary). */
export async function getEnrollmentSummary(termId?: string): Promise<EnrollmentSummary> {
  "use cache";
  cacheTag("enrollment-summary");
  cacheLife("minutes");

  const term = termId
    ? await prisma.term.findUnique({ where: { id: termId } })
    : await prisma.term.findFirst({ where: { active: true } });
  if (!term) return { termCode: null, byProgramYear: [] };
  const rows = await prisma.enrollment.findMany({
    where: { termId: term.id, softDeleted: false, status: { in: ["ENROLLED", "COMPLETED"] } },
    select: { studentId: true, student: { select: { program: true, yearLevel: true } } },
  });
  const groups = new Map<string, { program: string; yearLevel: number; students: Set<string>; enrollments: number }>();
  for (const r of rows) {
    const key = `${r.student.program}|${r.student.yearLevel}`;
    const g = groups.get(key) ?? { program: r.student.program, yearLevel: r.student.yearLevel, students: new Set<string>(), enrollments: 0 };
    g.students.add(r.studentId);
    g.enrollments += 1;
    groups.set(key, g);
  }
  return {
    termCode: term.code,
    byProgramYear: [...groups.values()]
      .map((g) => ({ program: g.program, yearLevel: g.yearLevel, students: g.students.size, enrollments: g.enrollments }))
      .sort((a, b) => a.program.localeCompare(b.program) || a.yearLevel - b.yearLevel),
  };
}

export type ObeRollup = {
  /** programOutcome -> program -> average ratio (0..1) */
  heatmap: Record<string, Record<string, number>>;
  programs: string[];
  outcomes: string[];
};

/** Institution OBE rollup (assessed): average attainment per (program × program-outcome). */
export async function getObeRollup(): Promise<ObeRollup> {
  const students = await prisma.student.findMany({
    where: { softDeleted: false, enrollments: { some: { status: "COMPLETED", gradeApproved: true } } },
    select: { id: true, program: true },
  });

  const sums = new Map<string, Map<string, { sum: number; n: number }>>();
  const programs = new Set<string>();
  const outcomesSet = new Set<string>();
  for (const student of students) {
    programs.add(student.program);
    const attainment = await computeOutcomeAttainment(student.id);
    for (const a of attainment) {
      const code = a.programOutcome.code;
      outcomesSet.add(code);
      const perPo = sums.get(code) ?? new Map();
      const cell = perPo.get(student.program) ?? { sum: 0, n: 0 };
      cell.sum += a.attainmentRatio;
      cell.n += 1;
      perPo.set(student.program, cell);
      sums.set(code, perPo);
    }
  }
  const heatmap: Record<string, Record<string, number>> = {};
  for (const [po, perPo] of sums) {
    heatmap[po] = {};
    for (const [program, cell] of perPo) heatmap[po][program] = cell.n === 0 ? 0 : cell.sum / cell.n;
  }
  return {
    heatmap,
    programs: [...programs].sort(),
    outcomes: [...outcomesSet].sort(),
  };
}
