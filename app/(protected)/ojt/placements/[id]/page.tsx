import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { DailyLogForm, DailyLogReviewButtons, EvaluationForm, PlacementActions, ScheduleVisitButton, SiteVisitForm } from "@/components/phase13/forms";

async function OjtPlacementDetailPageContent({ params, searchParams }: PageProps<"/ojt/placements/[id]">) {
  await requireRole("ADMIN", "OJT_COORDINATOR", "REGISTRAR", "FACULTY", "STUDENT");
  const { id } = await params;
  const sp = await searchParams;
  const tab = typeof sp?.tab === "string" ? sp.tab : "Overview";
  const placement = await prisma.ojtPlacement.findUnique({
    where: { id },
    include: {
      student: { select: { studentId: true, firstName: true, lastName: true, program: true } },
      company: true,
      supervisor: true,
      facultyAdviser: { select: { firstName: true, lastName: true } },
      ojtProgram: true,
      dailyLogs: { orderBy: { logDate: "desc" }, take: 100 },
      evaluations: { orderBy: { evaluationDate: "desc" } },
      visits: { orderBy: { visitDate: "desc" } },
    },
  });
  if (!placement) return <p className="text-sm text-destructive">Placement not found.</p>;
  const TABS = ["Overview", "Daily Logs", "Evaluations", "Site Visits", "Documents", "Grade"] as const;
  const pct = placement.expectedHours ? Math.round((placement.completedHours / placement.expectedHours) * 100) : 0;
  const supName = placement.supervisor ? `${placement.supervisor.lastName}` : "—";
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{placement.student.lastName}, {placement.student.firstName} ({placement.student.studentId})</h1>
        <Badge>{placement.status}</Badge>
        <span className="text-muted-foreground">{placement.ojtProgram.code} @ {placement.company.name} · Supervisor {supName}{placement.facultyAdviser ? ` · Adviser ${placement.facultyAdviser.lastName}` : ""}</span>
      </div>
      <div>
        <div className="h-3 overflow-hidden rounded bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="OJT hours progress">
          <div className="h-full bg-primary" style={{ width: `${Math.min(100, pct)}%` }} />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{placement.completedHours} / {placement.expectedHours} hours ({pct}%) · required {placement.ojtProgram.requiredHours}h</p>
      </div>
      <nav aria-label="Placement sections" className="flex flex-wrap gap-1">
        {TABS.map((t) => (
          <a key={t} href={`/ojt/placements/${placement.id}?tab=${encodeURIComponent(t)}`} className={`rounded-md border px-3 py-1.5 text-sm ${t === tab ? "bg-primary text-primary-foreground" : "hover:bg-accent"}`}>{t}</a>
        ))}
      </nav>
      <PlacementActions placementId={placement.id} status={placement.status} />

      {tab === "Overview" && (
        <div className="grid gap-3 rounded-md border p-4 text-sm sm:grid-cols-2">
          <Detail label="Status" value={placement.status} />
          <Detail label="Work mode" value={placement.workMode} />
          <Detail label="Start / End" value={`${placement.startDate?.toISOString().slice(0, 10) ?? "—"} → ${placement.endDate?.toISOString().slice(0, 10) ?? "—"}`} />
          <Detail label="Orientation / NDA / Insurance" value={`${placement.safetyOrientationAt ? "✓" : "—"} / ${placement.ndaSignedAt ? "✓" : "—"} / ${placement.insuranceEnrolledAt ? "✓" : "—"}`} />
          {placement.terminationReason && <Detail label="Termination" value={placement.terminationReason} />}
        </div>
      )}

      {tab === "Daily Logs" && (
        <div className="space-y-3">
          <DailyLogForm placementId={placement.id} />
          <div className="space-y-2">
            {placement.dailyLogs.map((l) => (
              <div key={l.id} className="rounded-md border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{l.logDate.toISOString().slice(0, 10)}</span>
                  <Badge variant={l.status === "FACULTY_REVIEWED" ? "default" : l.status === "REJECTED" ? "destructive" : "secondary"}>{l.status.replace(/_/g, " ")}</Badge>
                  <span className="text-muted-foreground">{Number(l.hoursWorked.toFixed(2))}h</span>
                  <span className="ml-auto"><DailyLogReviewButtons logId={l.id} /></span>
                </div>
                <p className="mt-1">{l.tasksAccomplished}</p>
                {l.reviewNote && <p className="text-xs text-destructive">Review: {l.reviewNote}</p>}
              </div>
            ))}
            {placement.dailyLogs.length === 0 && <p className="text-sm text-muted-foreground">No logs yet.</p>}
          </div>
        </div>
      )}

      {tab === "Evaluations" && (
        <div className="space-y-3">
          <EvaluationForm placementId={placement.id} />
          {placement.evaluations.map((e) => (
            <div key={e.id} className="rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{e.evaluatorType}</Badge>
                <Badge>{e.period} · {e.overallRating}</Badge>
                <span className="text-muted-foreground">{e.evaluationDate.toISOString().slice(0, 10)}</span>
              </div>
              {e.strengths && <p className="mt-1">Strengths: {e.strengths}</p>}
              {e.areasForImprovement && <p className="text-muted-foreground">Improve: {e.areasForImprovement}</p>}
              {e.recommendation && <p className="text-muted-foreground">Recommendation: {e.recommendation}</p>}
            </div>
          ))}
          {placement.evaluations.length === 0 && <p className="text-sm text-muted-foreground">No evaluations yet.</p>}
        </div>
      )}

      {tab === "Site Visits" && (
        <div className="space-y-3">
          <ScheduleVisitButton placementId={placement.id} />
          <SiteVisitForm placementId={placement.id} />
          {placement.visits.map((v) => (
            <div key={v.id} className="rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{v.visitDate.toISOString().slice(0, 10)}</span>
                <Badge variant="outline">{v.visitType}</Badge>
              </div>
              <p className="mt-1">{v.observations}</p>
              {v.concerns && <p className="text-destructive">Concerns: {v.concerns}</p>}
              {v.actionsRequired && <p className="text-muted-foreground">Actions: {v.actionsRequired}</p>}
            </div>
          ))}
          {placement.visits.length === 0 && <p className="text-sm text-muted-foreground">No visits recorded.</p>}
        </div>
      )}

      {tab === "Documents" && (
        <div className="rounded-md border p-3 text-sm">
          <p>Contract: {placement.contractBlobUrl ? <a className="underline" href={placement.contractBlobUrl}>view</a> : "—"}</p>
          <p>Clearance: {placement.clearanceBlobUrl ? <a className="underline" href={placement.clearanceBlobUrl}>view</a> : "—"}</p>
          <p>Completion letter: {placement.completionLetterBlobUrl ? <a className="underline" href={placement.completionLetterBlobUrl}>view</a> : "—"}</p>
          <p>Evaluation: {placement.evaluationBlobUrl ? <a className="underline" href={placement.evaluationBlobUrl}>view</a> : "—"}</p>
        </div>
      )}

      {tab === "Grade" && (
        <div className="rounded-md border p-3 text-sm">
          <p>Final grade: <span className="font-medium">{placement.finalGrade ?? "—"}</span></p>
          <p className="text-muted-foreground">Recorded {placement.gradeRecordedAt?.toISOString().slice(0, 10) ?? "—"} · Completion requires hours ≥ required, supervisor + faculty FINAL evaluations, no suspension/holds (no override flag).</p>
        </div>
      )}
    </section>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="font-medium">{value}</p>
    </div>
  );
}

export default function OjtPlacementDetailPage(props: Parameters<typeof OjtPlacementDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <OjtPlacementDetailPageContent {...props} />
    </Suspense>
  );
}
