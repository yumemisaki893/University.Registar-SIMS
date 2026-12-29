import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function OjtSiteVisitsPageContent() {
  await requireRole("ADMIN", "OJT_COORDINATOR", "REGISTRAR", "FACULTY");
  const rows = await prisma.ojtSiteVisit.findMany({
    orderBy: { visitDate: "desc" }, take: 100,
    include: { placement: { include: { student: { select: { studentId: true, lastName: true } } } } },
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Site Visit Queue</h1>
      <div className="space-y-2">
        {rows.map((v) => (
          <div key={v.id} className="rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{v.placement.student.lastName} ({v.placement.student.studentId})</span>
              <Badge variant="outline">{v.visitType}</Badge>
              <span className="text-muted-foreground">{v.visitDate.toISOString().slice(0, 10)}</span>
              <a className="ml-auto underline" href={`/ojt/placements/${v.placementId}?tab=Site%20Visits`}>Placement</a>
            </div>
            <p className="mt-1 text-muted-foreground">{v.observations}</p>
            {v.concerns && <p className="text-destructive">Concerns: {v.concerns}</p>}
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No site visits.</p>}
      </div>
    </section>
  );
}

export default function OjtSiteVisitsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <OjtSiteVisitsPageContent />
    </Suspense>
  );
}
