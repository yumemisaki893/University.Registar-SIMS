import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { IncidentForms } from "@/components/enterprise/forms";

async function SecurityIncidentsPageContent({ searchParams }: PageProps<"/security/incidents">) {
  await requireRole("ADMIN", "ICT_ADMIN", "ICT_SENIOR");
  const sp = await searchParams;
  const severity = typeof sp?.severity === "string" ? sp.severity : undefined;
  const status = typeof sp?.status === "string" ? sp.status : undefined;
  const rows = await prisma.incidentResponseRecord.findMany({
    where: {
      ...(severity ? { severity: severity as never } : {}),
      ...(status ? { status: status as never } : {}),
    },
    orderBy: { detectedAt: "desc" },
    take: 100,
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Security Incidents</h1>
      <p className="text-sm text-muted-foreground">DPA breach-notification artifacts (NPC Circular 16-01). Retained 10 years after closure. Auto-escalations from conditional access and repeated access-limit violations appear here automatically.</p>
      <IncidentForms />
      <form method="get" className="flex flex-wrap items-end gap-2">
        <label className="block space-y-1 text-sm">Severity<select name="severity" defaultValue={severity ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm"><option value="">any</option>{["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="block space-y-1 text-sm">Status<select name="status" defaultValue={status ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm"><option value="">any</option>{["OPEN", "CONTAINED", "ERADICATED", "RECOVERED", "CLOSED", "POSTMORTEM_DONE"].map((s) => <option key={s}>{s}</option>)}</select></label>
        <button className="h-9 rounded-md bg-primary px-3 text-sm text-primary-foreground" type="submit">Filter</button>
      </form>
      <div className="space-y-2">
        {rows.map((i) => (
          <Link key={i.id} href={`/security/incidents/${i.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{i.incidentNumber}</span>
            <Badge variant={i.severity === "CRITICAL" || i.severity === "HIGH" ? "destructive" : "secondary"}>{i.severity}</Badge>
            <Badge variant="outline">{i.status.replace(/_/g, " ")}</Badge>
            {i.reportableToNpc && <Badge variant="destructive">NPC REPORTABLE</Badge>}
            <span className="text-muted-foreground">{i.category.replace(/_/g, " ")} · {i.detectedAt.toISOString().slice(0, 10)} · {i.description.slice(0, 80)}</span>
          </Link>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No incidents match.</p>}
      </div>
    </section>
  );
}

export default function SecurityIncidentsPage(props: Parameters<typeof SecurityIncidentsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <SecurityIncidentsPageContent {...props} />
    </Suspense>
  );
}
