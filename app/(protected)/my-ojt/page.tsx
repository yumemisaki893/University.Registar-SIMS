import { Suspense } from "react";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { DailyLogForm } from "@/components/phase13/forms";

async function MyOjtPageContent() {
  const actor = await requireUser();
  const me = actor.role === "STUDENT"
    ? await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } })
    : null;
  const studentId = me?.linkedStudentId ?? null;
  if (!studentId) return <p className="text-sm text-muted-foreground">No linked student record.</p>;
  const placements = await prisma.ojtPlacement.findMany({
    where: { studentId },
    include: {
      company: { select: { name: true } },
      ojtProgram: { select: { code: true, requiredHours: true } },
      dailyLogs: { orderBy: { logDate: "desc" }, take: 30 },
      evaluations: { orderBy: { evaluationDate: "desc" } },
    },
    orderBy: { proposedAt: "desc" },
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">My OJT</h1>
      {placements.map((p) => {
        const pct = p.expectedHours ? Math.round((p.completedHours / p.expectedHours) * 100) : 0;
        return (
          <div key={p.id} className="space-y-3 rounded-md border p-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium">{p.ojtProgram.code} @ {p.company.name}</span>
              <Badge>{p.status}</Badge>
              {p.finalGrade && <Badge variant="outline">grade {p.finalGrade}</Badge>}
            </div>
            <div>
              <div className="h-3 overflow-hidden rounded bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="OJT hours progress">
                <div className="h-full bg-primary" style={{ width: `${Math.min(100, pct)}%` }} />
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{p.completedHours} / {p.expectedHours} hours ({pct}%)</p>
            </div>
            {p.status === "ACTIVE" && <DailyLogForm placementId={p.id} />}
            <div className="space-y-1 text-sm">
              {p.dailyLogs.map((l) => (
                <div key={l.id} className="flex items-center gap-2 border-b py-1 last:border-0">
                  <span>{l.logDate.toISOString().slice(0, 10)}</span>
                  <span className="text-muted-foreground">{Number(l.hoursWorked.toFixed(2))}h — {l.tasksAccomplished}</span>
                  <Badge variant={l.status === "FACULTY_REVIEWED" ? "default" : l.status === "REJECTED" ? "destructive" : "secondary"}>{l.status.replace(/_/g, " ")}</Badge>
                </div>
              ))}
            </div>
            {p.status === "COMPLETED" && p.evaluations.length > 0 && (
              <div className="text-sm">
                <p className="font-medium">Evaluations</p>
                {p.evaluations.map((e) => <p key={e.id} className="text-muted-foreground">{e.evaluatorType} ({e.period}): {e.overallRating}</p>)}
              </div>
            )}
          </div>
        );
      })}
      {placements.length === 0 && <p className="text-sm text-muted-foreground">No OJT placement yet. Contact the OJT coordinator.</p>}
    </section>
  );
}

export default function MyOjtPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyOjtPageContent />
    </Suspense>
  );
}
