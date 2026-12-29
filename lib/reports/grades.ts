import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";

export type GradeDistribution = {
  subjectCode: string;
  termCode: string;
  total: number;
  buckets: { grade: string; count: number }[];
};

/** Cached grade histogram per subject/term (tag: grade-distribution). */
export async function getGradeDistribution(termId?: string): Promise<GradeDistribution[]> {
  "use cache";
  cacheTag("grade-distribution");
  cacheLife("hours");

  const term = termId
    ? await prisma.term.findUnique({ where: { id: termId } })
    : await prisma.term.findFirst({ where: { active: true } });
  if (!term) return [];
  const rows = await prisma.enrollment.findMany({
    where: { termId: term.id, gradeApproved: true, grade: { not: null }, softDeleted: false },
    select: { grade: true, section: { select: { subject: { select: { code: true } } } } },
  });
  const bySubject = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const code = r.section.subject.code;
    const buckets = bySubject.get(code) ?? new Map<string, number>();
    buckets.set(r.grade!, (buckets.get(r.grade!) ?? 0) + 1);
    bySubject.set(code, buckets);
  }
  return [...bySubject.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([subjectCode, buckets]) => ({
      subjectCode,
      termCode: term.code,
      total: [...buckets.values()].reduce((s, n) => s + n, 0),
      buckets: [...buckets.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([grade, count]) => ({ grade, count })),
    }));
}
