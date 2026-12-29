import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { CIActions, CICycleForm } from "@/components/qa/forms";
import { getProgramsForChair } from "@/lib/qa/assignments";

async function CICyclesPageContent() {
  const user = await requireRole("ADMIN", "QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "REGISTRAR");
  const faculty = await prisma.faculty.findFirst({ where: { userId: user.id }, select: { id: true } }).catch(() => null);
  const chairPrograms = user.role === "PROGRAM_CHAIR" && faculty ? await getProgramsForChair(faculty.id) : null;
  const [cycles, programs, users] = await Promise.all([
    prisma.continuousImprovementCycle.findMany({
      where: chairPrograms ? { program: { in: chairPrograms } } : {},
      orderBy: { startedAt: "desc" },
      take: 50,
    }).catch(() => []),
    prisma.student.findMany({ select: { program: true }, distinct: ["program"] }).catch(() => []),
    prisma.user.findMany({ where: { role: { in: ["PROGRAM_CHAIR", "QUALITY_ASSURANCE_OFFICER", "ADMIN", "FACULTY"] } }, select: { id: true, name: true, email: true }, take: 100 }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Continuous Improvement (PDCA)</h1>
      <CICycleForm
        programs={[...new Set(programs.map((p) => p.program))].sort()}
        users={users.map((u) => ({ id: u.id, name: u.name ?? u.email }))}
      />
      <div className="space-y-3">
        {cycles.map((c) => {
          const check = c.checkJson as { outcomeAttainmentDelta?: number } | null;
          const evidence = (c.evidenceBlobUrlsJson as string[] | null) ?? [];
          return (
            <div key={c.id} className="space-y-2 rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{c.program}</span>
                <Badge>{c.cycleStatus}</Badge>
                <span className="text-muted-foreground">{c.academicYear}{c.linkedOutcomeCode ? ` · outcome ${c.linkedOutcomeCode}` : ""}{check?.outcomeAttainmentDelta !== undefined && check.outcomeAttainmentDelta !== null ? ` · attainment Δ ${check.outcomeAttainmentDelta}` : ""}</span>
                {evidence.length > 0 && <span className="text-xs">{evidence.length} evidence file(s)</span>}
              </div>
              <CIActions cycleId={c.id} status={c.cycleStatus} />
            </div>
          );
        })}
        {cycles.length === 0 && <p className="text-sm text-muted-foreground">No CI cycles yet.</p>}
      </div>
    </section>
  );
}

export default function CICyclesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CICyclesPageContent />
    </Suspense>
  );
}
