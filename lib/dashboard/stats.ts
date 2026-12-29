import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";

export type DashboardStats = {
  totalActiveStudents: number;
  enrolledThisTerm: number;
  currentTerm: string | null;
  pendingRectifications: number;
  recentCreations7d: number;
  sectionsAtCapacity: number;
};

/**
 * Cached dashboard aggregates. No session reads inside (cache-safe).
 * "Enrolled this term": live ENROLLED count for the ACTIVE term (Phase 3).
 * Invalidated with revalidateTag('dashboard-stats','max') +
 * revalidateTag('obe-attainment','max') from enrollment/grade mutations.
 */
export async function getDashboardStats(): Promise<DashboardStats> {
  "use cache";
  cacheTag("dashboard-stats");
  cacheLife("minutes");

  const since7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const activeTerm = await prisma.term.findFirst({ where: { active: true }, select: { id: true, code: true } });

  const [totalActiveStudents, enrolledThisTerm, pendingRectifications, recentCreations7d, sectionsAtCapacity] =
    await Promise.all([
      prisma.student.count({ where: { status: "ACTIVE", softDeleted: false } }),
      activeTerm
        ? prisma.enrollment.count({ where: { termId: activeTerm.id, status: "ENROLLED", softDeleted: false } })
        : 0,
      prisma.rectificationRequest.count({ where: { status: "PENDING" } }),
      prisma.student.count({ where: { createdAt: { gte: since7d }, softDeleted: false } }),
      prisma.section.count({ where: { isActive: true, enrolledCount: { gte: 1 } } }).then(async (n) => {
        // enrolledCount/capacity comparison must happen per-row (Prisma can't compare columns).
        const full = await prisma.section.findMany({
          where: { isActive: true, enrolledCount: { gt: 0 } },
          select: { enrolledCount: true, capacity: true },
        });
        void n;
        return full.filter((s) => s.enrolledCount >= s.capacity).length;
      }),
    ]);

  return {
    totalActiveStudents,
    enrolledThisTerm,
    currentTerm: activeTerm?.code ?? null,
    pendingRectifications,
    recentCreations7d,
    sectionsAtCapacity,
  };
}
