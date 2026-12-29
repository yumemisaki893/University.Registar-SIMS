import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { CaseActions } from "@/components/conduct/conduct-actions";
import { writeAudit } from "@/lib/audit/log";

async function ConductCasePageContent({ params }: PageProps<"/conduct/cases/[id]">) {
  const user = await requireRole("DISCIPLINE_OFFICER", "ADMIN", "REGISTRAR", "COUNSELOR");
  const { id } = await params;
  const kase = await prisma.disciplinaryCase.findUnique({
    where: { id },
    include: {
      incident: { include: { student: true } },
      sanctions: true,
    },
  });
  if (!kase) return <p className="text-sm text-destructive">Case not found.</p>;

  // Confidential-access audit: every read by a non-owner role is logged.
  await writeAudit({
    actorId: user.id,
    action: "conduct.report",
    entityType: "DisciplinaryCase",
    entityId: kase.id,
    after: { view: true, caseNumber: kase.caseNumber },
  }).catch(() => undefined);

  const steps = (kase.dueProcessStepsJson as { step: string; completedAt: string; by: string; notes: string }[] | null) ?? [];
  const canManage = user.role === "DISCIPLINE_OFFICER" || user.role === "ADMIN";
  const canAppeal = kase.status === "RESOLVED";
  const canResolveAppeal = user.role === "ADMIN" && kase.status === "APPEALED";

  return (
    <section className="space-y-4 print:p-0">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Case {kase.caseNumber}</h1>
        <Badge>{kase.status}</Badge>
        <span className="text-muted-foreground">Respondent: {kase.incident.student.lastName}, {kase.incident.student.firstName} ({kase.incident.student.studentId})</span>
      </div>

      <div className="rounded-md border p-3 text-sm">
        <p className="font-medium">Incident — {kase.incident.category} ({kase.incident.severity})</p>
        <p className="mt-1 text-muted-foreground">{kase.incident.description}</p>
        <p className="text-xs text-muted-foreground">Occurred {kase.incident.occurredAt.toISOString().slice(0, 10)}{kase.incident.location ? ` · ${kase.incident.location}` : ""} · reported by {kase.incident.reportedByRole}</p>
      </div>

      <div className="rounded-md border p-3 text-sm">
        <p className="font-medium">Due-process timeline (RA 10627)</p>
        <ol className="mt-1 space-y-1">
          {steps.map((s, i) => (
            <li key={i}><Badge variant="outline">{s.step}</Badge> <span className="text-muted-foreground">{s.completedAt.slice(0, 10)} — {s.notes}</span></li>
          ))}
        </ol>
        {kase.hearingAt && <p className="mt-2">Hearing: {kase.hearingAt.toISOString().slice(0, 16).replace("T", " ")}</p>}
        {kase.hearingNotes && <p className="mt-1">Notes: {kase.hearingNotes}</p>}
        {kase.resolutionSummary && <p className="mt-1">Resolution: {kase.resolutionSummary}</p>}
        {kase.appealDeadline && kase.status === "RESOLVED" && <p className="mt-1 text-muted-foreground">Appeal deadline: {kase.appealDeadline.toISOString().slice(0, 10)}</p>}
        {kase.status === "APPEALED" && <p className="mt-1">Appeal: {kase.appealOutcome}</p>}
        {kase.status === "APPEAL_RESOLVED" && <p className="mt-1">Appeal outcome: {kase.appealOutcome}</p>}
      </div>

      <div className="rounded-md border p-3 text-sm">
        <p className="font-medium">Sanctions</p>
        <ul className="mt-1 space-y-1">
          {kase.sanctions.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2">
              <Badge variant={s.status === "ACTIVE" ? "destructive" : "secondary"}>{s.sanctionType} · {s.status}</Badge>
              <span>{s.description}</span>
            </li>
          ))}
          {kase.sanctions.length === 0 && <li className="text-muted-foreground">None imposed.</li>}
        </ul>
      </div>

      <CaseActions caseId={kase.id} canManage={canManage} canAppeal={canAppeal} canResolveAppeal={canResolveAppeal} />

      <p className="text-sm print:hidden">
        <Link className="underline" href={`/students/${kase.incident.studentId}?tab=conduct`}>Student conduct tab</Link>
      </p>
    </section>
  );
}

export default function ConductCasePage(props: Parameters<typeof ConductCasePageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ConductCasePageContent {...props} />
    </Suspense>
  );
}
