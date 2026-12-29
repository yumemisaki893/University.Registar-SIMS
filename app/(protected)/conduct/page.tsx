import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function ConductLandingPageContent() {
  await requireRole("DISCIPLINE_OFFICER", "ADMIN", "REGISTRAR");
  const [openIncidents, activeCases] = await Promise.all([
    prisma.disciplinaryIncident.findMany({ where: { status: { in: ["REPORTED", "UNDER_INVESTIGATION"] } }, orderBy: { occurredAt: "desc" }, take: 20, include: { student: { select: { studentId: true, firstName: true, lastName: true } } } }),
    prisma.disciplinaryCase.findMany({ where: { status: { in: ["OPEN", "HEARING_SCHEDULED", "APPEALED"] } }, orderBy: { createdAt: "desc" }, take: 20, include: { incident: { include: { student: { select: { studentId: true, lastName: true, firstName: true } } } } } }),
  ]);

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Conduct — RA 10627 Queue</h1>
      <div>
        <h2 className="font-semibold">Open incidents ({openIncidents.length})</h2>
        <ul className="mt-1 space-y-1 text-sm">
          {openIncidents.map((i) => (
            <li key={i.id} className="rounded-md border p-2">
              <Link className="underline" href="/conduct/incidents">{i.student.lastName}, {i.student.firstName} ({i.student.studentId})</Link>{" "}
              <Badge variant="outline">{i.category}</Badge> <Badge variant="secondary">{i.status}</Badge>{" "}
              <span className="text-muted-foreground">{i.occurredAt.toISOString().slice(0, 10)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h2 className="font-semibold">Active cases ({activeCases.length})</h2>
        <ul className="mt-1 space-y-1 text-sm">
          {activeCases.map((c) => (
            <li key={c.id} className="rounded-md border p-2">
              <Link className="underline" href={`/conduct/cases/${c.id}`}>{c.caseNumber}</Link>{" "}
              <Badge variant="secondary">{c.status}</Badge>{" "}
              <span className="text-muted-foreground">{c.incident.student.lastName}, {c.incident.student.firstName}{c.hearingAt ? ` · hearing ${c.hearingAt.toISOString().slice(0, 10)}` : ""}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export default function ConductLandingPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ConductLandingPageContent />
    </Suspense>
  );
}
