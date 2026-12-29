import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { LinkInterventionButton, LogInterventionForm, ResolveAlertForm } from "@/components/counselor/counselor-actions";
import { getStudentAttendance } from "@/lib/attendance/actions";
import { computeOutcomeAttainment } from "@/lib/obe/attainment";

async function CounselorStudentPageContent({ params }: PageProps<"/counselor/students/[id]">) {
  await requireRole("COUNSELOR", "ADMIN", "REGISTRAR");
  const { id } = await params;
  const student = await prisma.student.findUnique({ where: { id: id.length > 12 ? id : undefined } }).catch(() => null)
    ?? await prisma.student.findFirst({ where: { OR: [{ id }, { studentId: id }] } });
  if (!student) return <p className="text-sm text-destructive">Student not found.</p>;

  const [alerts, interventions, attainment, attendance] = await Promise.all([
    prisma.earlyWarningAlert.findMany({ where: { studentId: student.id }, orderBy: { raisedAt: "desc" }, take: 100 }),
    prisma.interventionRecord.findMany({ where: { studentId: student.id }, orderBy: { initiatedAt: "desc" }, take: 100 }),
    computeOutcomeAttainment(student.id).catch(() => []),
    getStudentAttendance(student.id).catch(() => null),
  ]);
  const latestIntervention = interventions[0];

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">{student.lastName}, {student.firstName} ({student.studentId})</h1>
      <p className="text-sm text-muted-foreground">{student.program} · Year {student.yearLevel} · {student.status}</p>

      <div className="space-y-2">
        <h2 className="font-semibold">Alerts timeline</h2>
        {alerts.map((a) => (
          <div key={a.id} className="rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={a.severity === "CRITICAL" ? "destructive" : "secondary"}>{a.severity}</Badge>
              <span className="font-medium">{a.category.replace(/_/g, " ")}</span>
              <span className="text-muted-foreground">{a.raisedAt.toISOString().slice(0, 10)}</span>
              {a.resolvedAt ? <Badge>RESOLVED</Badge> : <Badge variant="outline">OPEN</Badge>}
            </div>
            <p className="mt-1 text-muted-foreground">{a.rationale}</p>
            {a.resolutionNote && <p className="text-xs">Resolution: {a.resolutionNote}</p>}
            {!a.resolvedAt && (
              <div className="mt-2 flex flex-wrap gap-2">
                <ResolveAlertForm alertId={a.id} />
                {latestIntervention && <LinkInterventionButton alertId={a.id} interventionId={latestIntervention.id} />}
              </div>
            )}
          </div>
        ))}
        {alerts.length === 0 && <p className="text-sm text-muted-foreground">No alerts.</p>}
      </div>

      <LogInterventionForm studentId={student.id} />

      <div className="rounded-md border p-3 text-sm">
        <h2 className="font-semibold">Interventions history</h2>
        <ul className="mt-1 space-y-1">
          {interventions.map((i) => (
            <li key={i.id} className="border-b py-1 last:border-0">
              <Badge variant="outline">{i.type}</Badge> {i.initiatedAt.toISOString().slice(0, 10)}
              {i.scheduledAt ? ` · scheduled ${i.scheduledAt.toISOString().slice(0, 10)}` : ""}
              {i.notes ? ` — ${i.notes}` : ""}{i.outcome ? ` · outcome: ${i.outcome}` : ""}
            </li>
          ))}
          {interventions.length === 0 && <li className="text-muted-foreground">None logged.</li>}
        </ul>
      </div>

      {attainment.length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <h2 className="font-semibold">Outcome attainment (assessed)</h2>
          <ul className="mt-1 space-y-0.5">
            {attainment.map((a) => (
              <li key={a.programOutcome.code}>{a.programOutcome.code}: {Math.round(a.attainmentRatio * 100)}%{a.inferred ? " (inferred)" : ""}</li>
            ))}
          </ul>
        </div>
      )}
      {attendance?.ok && (
        <div className="rounded-md border p-3 text-sm">
          <h2 className="font-semibold">Attendance</h2>
          <ul className="mt-1 space-y-0.5">
            {(attendance.data as { subjectCode: string; percent: number | null; minimumPercent: number | null }[]).map((r, i) => (
              <li key={i}>{r.subjectCode}: {r.percent === null ? "—" : `${r.percent}%`}{r.minimumPercent !== null ? ` (min ${r.minimumPercent}%)` : ""}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export default function CounselorStudentPage(props: Parameters<typeof CounselorStudentPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CounselorStudentPageContent {...props} />
    </Suspense>
  );
}
