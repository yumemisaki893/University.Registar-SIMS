import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { EscalateButton, ReportIncidentForm } from "@/components/campus/forms";

async function DormitoryIncidentsPageContent() {
  await requireRole("ADMIN", "DORM_MANAGER", "REGISTRAR");
  const [rows, dorms, students] = await Promise.all([
    prisma.dormitoryIncident.findMany({
      orderBy: { occurredAt: "desc" }, take: 100,
      include: { student: { select: { studentId: true, lastName: true, firstName: true } }, dormitory: { select: { code: true } } },
    }).catch(() => []),
    prisma.dormitory.findMany({ select: { id: true, code: true, name: true } }).catch(() => []),
    prisma.student.findMany({ where: { softDeleted: false }, orderBy: { lastName: "asc" }, take: 200, select: { id: true, studentId: true, firstName: true, lastName: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Dormitory Incidents</h1>
      <ReportIncidentForm
        dormitories={dorms.map((d) => ({ id: d.id, label: `${d.code} — ${d.name}` }))}
        students={students.map((s) => ({ id: s.id, label: `${s.lastName}, ${s.firstName} (${s.studentId})` }))}
      />
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.id} className="space-y-1 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{r.student.lastName}, {r.student.firstName} ({r.student.studentId})</span>
              <Badge variant="outline">{r.category}</Badge>
              <Badge variant={r.severity === "CRITICAL" || r.severity === "SERIOUS" ? "destructive" : "secondary"}>{r.severity}</Badge>
              <Badge>{r.resolutionStatus}</Badge>
              <span className="text-muted-foreground">{r.dormitory.code} · {r.occurredAt.toISOString().slice(0, 10)}</span>
              {r.resolutionStatus !== "ESCALATED" && <span className="ml-auto"><EscalateButton incidentId={r.id} /></span>}
            </div>
            <p className="text-muted-foreground">{r.description}</p>
            {r.linkedConductIncidentId && <p className="text-xs">Conduct case incident: <span className="font-mono">{r.linkedConductIncidentId}</span></p>}
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No incidents.</p>}
      </div>
    </section>
  );
}

export default function DormitoryIncidentsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <DormitoryIncidentsPageContent />
    </Suspense>
  );
}
