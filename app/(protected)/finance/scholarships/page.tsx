import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function ScholarshipsPageContent() {
  await requireRole("FINANCE", "ADMIN", "REGISTRAR");
  const rows = await prisma.scholarship.findMany({ orderBy: { sponsor: "asc" } });
  const counts = await prisma.scholarshipGrant.groupBy({ by: ["scholarshipId"], _count: { _all: true } });
  const countBy = new Map(counts.map((c) => [c.scholarshipId, c._count._all]));
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Scholarship Programs</h1>
      <p className="text-sm text-muted-foreground">Seeded programs (TES, TDP, CHED-MERIT, INST-ACADEMIC, DOST-SEI) start inactive — activate after Registrar configures coverage.</p>
      <div className="space-y-2">
        {rows.map((s) => (
          <div key={s.id} className="rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{s.code}</span>
              <span>{s.name}</span>
              <Badge variant="outline">{s.sponsor}</Badge>
              <Badge variant="secondary">{s.type.replace(/_/g, " ")}</Badge>
              {!s.isActive && <Badge variant="destructive">inactive</Badge>}
              <span className="text-muted-foreground">{countBy.get(s.id) ?? 0} grants</span>
            </div>
            <pre className="mt-1 overflow-auto rounded bg-muted p-2 text-xs">{JSON.stringify(s.coverageJson, null, 2)}</pre>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function ScholarshipsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ScholarshipsPageContent />
    </Suspense>
  );
}
