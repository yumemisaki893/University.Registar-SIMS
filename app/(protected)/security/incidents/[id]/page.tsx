import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { IncidentForms } from "@/components/enterprise/forms";

async function SecurityIncidentDetailPageContent({ params }: PageProps<"/security/incidents/[id]">) {
  await requireRole("ADMIN", "ICT_ADMIN", "ICT_SENIOR");
  const { id } = await params;
  const incident = await prisma.incidentResponseRecord.findUnique({ where: { id } }).catch(() => null);
  if (!incident) return <p className="text-sm text-destructive">Incident not found.</p>;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{incident.incidentNumber}</h1>
        <Badge variant={incident.severity === "CRITICAL" || incident.severity === "HIGH" ? "destructive" : "secondary"}>{incident.severity}</Badge>
        <Badge>{incident.status.replace(/_/g, " ")}</Badge>
        {incident.reportableToNpc && <Badge variant="destructive">NPC REPORTABLE</Badge>}
      </div>
      <IncidentForms id={incident.id} />
      <div className="grid gap-2 rounded-md border p-4 text-sm sm:grid-cols-2">
        <p><strong>Category:</strong> {incident.category.replace(/_/g, " ")}</p>
        <p><strong>Detected:</strong> {incident.detectedAt.toISOString().slice(0, 16).replace("T", " ")} by {incident.detectedBy}</p>
        <p className="sm:col-span-2"><strong>Description:</strong> {incident.description}</p>
        {incident.containmentSummary && <p><strong>Containment:</strong> {incident.containmentSummary}</p>}
        {incident.eradicationSummary && <p><strong>Eradication:</strong> {incident.eradicationSummary}</p>}
        {incident.recoverySummary && <p><strong>Recovery:</strong> {incident.recoverySummary}</p>}
        {incident.postMortemSummary && <p className="sm:col-span-2"><strong>Post-mortem:</strong> {incident.postMortemSummary}</p>}
        {incident.affectedSystemsJson ? <p><strong>Affected systems:</strong> {JSON.stringify(incident.affectedSystemsJson)}</p> : null}
        {incident.dataCategoryAffectedJson ? <p><strong>Data categories:</strong> {JSON.stringify(incident.dataCategoryAffectedJson)}</p> : null}
        <p><strong>NPC:</strong> {incident.reportableToNpc ? `${incident.npcReferenceNumber ?? "—"} · notified ${incident.npcNotifiedAt?.toISOString().slice(0, 10) ?? "—"}` : "not reportable"}</p>
        {incident.lessonsLearned && <p className="sm:col-span-2"><strong>Lessons learned:</strong> {incident.lessonsLearned}</p>}
      </div>
    </section>
  );
}

export default function SecurityIncidentDetailPage(props: Parameters<typeof SecurityIncidentDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <SecurityIncidentDetailPageContent {...props} />
    </Suspense>
  );
}
