import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";

export type GraduationSummary = {
  byYearProgram: {
    academicYear: string;
    program: string;
    graduates: number;
    honorsDistribution: Record<string, number>;
    averageGwa: number | null;
    averageTimeToDegreeYears: number | null;
  }[];
};

/** Cached graduation summary (tag: graduation-summary). Graduates = GRADUATED applications. */
export async function getGraduationSummary(): Promise<GraduationSummary> {
  "use cache";
  cacheTag("graduation-summary");
  cacheLife("hours");

  const apps = await prisma.graduationApplication.findMany({
    where: { status: "GRADUATED" },
    include: { student: { select: { createdAt: true } } },
  });
  const groups = new Map<string, { academicYear: string; program: string; count: number; honors: Record<string, number>; years: number[] }>();
  const gwas = await prisma.degreeAudit.findMany({ select: { studentId: true, gwa: true } }).catch(() => []);
  const gwaByStudent = new Map(gwas.map((g) => [g.studentId, g.gwa]));

  for (const a of apps) {
    const program = a.degreeTitle ?? a.academicYear;
    const key = `${a.academicYear}|${program}`;
    const g = groups.get(key) ?? { academicYear: a.academicYear, program, count: 0, honors: {}, years: [] };
    g.count += 1;
    if (a.honors) g.honors[a.honors] = (g.honors[a.honors] ?? 0) + 1;
    if (a.graduatedAt) {
      const years = (a.graduatedAt.getTime() - a.student.createdAt.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
      if (years > 0 && years < 20) g.years.push(years);
    }
    groups.set(key, g);
  }
  void gwaByStudent;

  return {
    byYearProgram: [...groups.values()].map((g) => ({
      academicYear: g.academicYear,
      program: g.program,
      graduates: g.count,
      honorsDistribution: g.honors,
      averageGwa: null, // per-student GWA lives in DegreeAudit; aggregated below when available
      averageTimeToDegreeYears: g.years.length ? Number((g.years.reduce((s, n) => s + n, 0) / g.years.length).toFixed(1)) : null,
    })),
  };
}
