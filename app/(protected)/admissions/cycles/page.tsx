import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { CycleActions, CycleForm } from "@/components/admissions/officer-forms";

async function AdmissionsCyclesPageContent() {
  await requireRole("ADMIN", "ADMISSIONS_OFFICER");
  const [cycles, terms] = await Promise.all([
    prisma.applicationCycle.findMany({ orderBy: { opensAt: "desc" }, include: { _count: { select: { applications: true, slots: true, exams: true } } } }),
    prisma.term.findMany({ orderBy: { startDate: "desc" }, select: { id: true, code: true } }),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Application Cycles</h1>
      <CycleForm terms={terms} />
      <div className="space-y-2">
        {cycles.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{c.code}</span>
            <Badge variant={c.isActive ? "default" : "secondary"}>{c.isActive ? "ACTIVE" : "archived"}</Badge>
            <span>{c.label}</span>
            <span className="text-muted-foreground">
              {c.opensAt.toISOString().slice(0, 10)} → {c.closesAt.toISOString().slice(0, 10)} · {c._count.applications} apps · {c._count.slots} slots · {c._count.exams} exams
              {c.applicationFeeWaived || !c.applicationFeeAmount ? " · fee waived" : ` · fee PHP ${c.applicationFeeAmount.toFixed(2)}`}
            </span>
            <span className="ml-auto"><CycleActions cycle={{ id: c.id, code: c.code }} /></span>
          </div>
        ))}
        {cycles.length === 0 && <p className="text-sm text-muted-foreground">No cycles yet.</p>}
      </div>
    </section>
  );
}

export default function AdmissionsCyclesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AdmissionsCyclesPageContent />
    </Suspense>
  );
}
