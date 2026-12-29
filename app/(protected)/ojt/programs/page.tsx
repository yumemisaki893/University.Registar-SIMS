import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { OjtProgramForm } from "@/components/phase13/forms";

async function OjtProgramsPageContent() {
  await requireRole("ADMIN", "OJT_COORDINATOR", "REGISTRAR");
  const [rows, programs] = await Promise.all([
    prisma.ojtProgram.findMany({ orderBy: { code: "asc" }, include: { _count: { select: { placements: true } } } }).catch(() => []),
    prisma.student.findMany({ select: { program: true }, distinct: ["program"] }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">OJT Programs</h1>
      <OjtProgramForm programs={[...new Set(programs.map((p) => p.program))].sort()} />
      <div className="space-y-2">
        {rows.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-mono font-medium">{p.code}</span>
            <span>{p.name}</span>
            <Badge variant="outline">{p.program}</Badge>
            <Badge variant={p.isActive ? "default" : "secondary"}>{p.isActive ? "active" : "inactive"}</Badge>
            <span className="text-muted-foreground">{p.requiredHours}h · {p.courseCode} ({p.courseUnits}u) · min {p.minUnitsCompleted}u{p.minGwa ? ` · GWA ${p.minGwa}` : ""} · years {JSON.stringify(p.allowedYearLevelsJson)} · {p._count.placements} placements</span>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No OJT programs.</p>}
      </div>
    </section>
  );
}

export default function OjtProgramsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <OjtProgramsPageContent />
    </Suspense>
  );
}
