import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { IncidentActions } from "@/components/conduct/conduct-actions";
import { ReportIncidentForm } from "@/components/conduct/report-incident-form";

async function ConductIncidentsPageContent({ searchParams }: PageProps<"/conduct/incidents">) {
  await requireRole("DISCIPLINE_OFFICER", "ADMIN", "REGISTRAR", "FACULTY", "COUNSELOR");
  const user = await getCurrentUser();
  const sp = await searchParams;
  const category = typeof sp?.category === "string" ? sp.category : undefined;
  const severity = typeof sp?.severity === "string" ? sp.severity : undefined;
  const status = typeof sp?.status === "string" ? sp.status : undefined;
  const rows = await prisma.disciplinaryIncident.findMany({
    where: {
      ...(category ? { category: category as never } : {}),
      ...(severity ? { severity: severity as never } : {}),
      ...(status ? { status: status as never } : {}),
    },
    orderBy: { occurredAt: "desc" },
    take: 200,
    include: { student: { select: { studentId: true, firstName: true, lastName: true } }, cases: { select: { id: true, caseNumber: true } } },
  });
  const students = await prisma.student.findMany({ where: { softDeleted: false }, orderBy: { lastName: "asc" }, take: 300, select: { id: true, studentId: true, firstName: true, lastName: true } });
  const canManage = user?.role === "DISCIPLINE_OFFICER" || user?.role === "ADMIN";

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Incidents</h1>
      <ReportIncidentForm students={students.map((s) => ({ id: s.id, label: `${s.lastName}, ${s.firstName} (${s.studentId})` }))} />
      <form method="get" className="flex flex-wrap items-end gap-2">
        <label className="block space-y-1 text-sm">Category<input name="category" defaultValue={category ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" /></label>
        <label className="block space-y-1 text-sm">Severity<input name="severity" defaultValue={severity ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" /></label>
        <label className="block space-y-1 text-sm">Status<input name="status" defaultValue={status ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" /></label>
        <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Filter</button>
      </form>
      <div className="space-y-2">
        {rows.map((i) => (
          <div key={i.id} className="rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{i.student.lastName}, {i.student.firstName} ({i.student.studentId})</span>
              <Badge variant="outline">{i.category}</Badge>
              <Badge variant={i.severity === "CRITICAL" || i.severity === "SERIOUS" ? "destructive" : "secondary"}>{i.severity}</Badge>
              <Badge>{i.status}</Badge>
              <span className="text-muted-foreground">{i.occurredAt.toISOString().slice(0, 10)}{i.location ? ` · ${i.location}` : ""}</span>
            </div>
            <p className="mt-1 text-muted-foreground">{i.description}</p>
            {i.cases[0] && <p className="mt-1">Case: <a className="underline" href={`/conduct/cases/${i.cases[0].id}`}>{i.cases[0].caseNumber}</a></p>}
            <div className="mt-2"><IncidentActions incidentId={i.id} canManage={canManage} /></div>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No incidents match.</p>}
      </div>
    </section>
  );
}

export default function ConductIncidentsPage(props: Parameters<typeof ConductIncidentsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ConductIncidentsPageContent {...props} />
    </Suspense>
  );
}
