import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { CurriculaManager } from "@/components/admin/curricula-client";

async function CurriculaPageContent() {
  await requireRole("ADMIN", "REGISTRAR");
  const [curricula, subjects] = await Promise.all([
    prisma.curriculum.findMany({
      orderBy: [{ program: "asc" }, { effectiveFrom: "desc" }],
      include: { requirements: true },
    }),
    prisma.subject.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, title: true, program: true, units: true } }),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Curricula</h1>
      <CurriculaManager
        curricula={curricula.map((c) => ({
          id: c.id,
          program: c.program,
          version: c.version,
          totalUnits: c.totalUnits,
          isActive: c.isActive,
          effectiveFrom: c.effectiveFrom.toISOString(),
          requirementCount: c.requirements.length,
          requirements: c.requirements.map((r) => ({
            id: r.id, subjectId: r.subjectId, category: r.category, isRequired: r.isRequired,
            minUnits: r.minUnits, minGrade: r.minGrade, minSubjects: r.minSubjects, notes: r.notes,
          })),
        }))}
        subjects={subjects}
      />
    </section>
  );
}

export default function CurriculaPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CurriculaPageContent />
    </Suspense>
  );
}
