import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { DailyLogReviewButtons, EvaluationForm } from "@/components/phase13/forms";

async function EmployerOjtPageContent() {
  const user = await requireRole("ADMIN", "OJT_COORDINATOR", "EMPLOYER_PARTNER", "CAREER_COUNSELOR");
  const supervisor = user.role === "EMPLOYER_PARTNER"
    ? await prisma.companySupervisor.findFirst({ where: { userId: user.id }, select: { id: true } }).catch(() => null)
    : null;
  const placements = await prisma.ojtPlacement.findMany({
    where: supervisor ? { supervisorId: supervisor.id } : {},
    include: {
      student: { select: { studentId: true, lastName: true, firstName: true } },
      company: { select: { name: true } },
      dailyLogs: { where: { status: "SUBMITTED" }, orderBy: { logDate: "desc" }, take: 30 },
    },
    orderBy: { proposedAt: "desc" },
    take: 50,
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">OJT Supervision</h1>
      {placements.map((p) => (
        <div key={p.id} className="space-y-2 rounded-md border p-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{p.student.lastName}, {p.student.firstName} ({p.student.studentId})</span>
            <Badge>{p.status}</Badge>
            <span className="text-muted-foreground">{p.company.name} · {p.completedHours}/{p.expectedHours}h</span>
          </div>
          {p.dailyLogs.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center gap-2 rounded border p-2 text-sm">
              <span>{l.logDate.toISOString().slice(0, 10)} · {Number(l.hoursWorked.toFixed(2))}h — {l.tasksAccomplished}</span>
              <span className="ml-auto"><DailyLogReviewButtons logId={l.id} /></span>
            </div>
          ))}
          <EvaluationForm placementId={p.id} />
        </div>
      ))}
      {placements.length === 0 && <p className="text-sm text-muted-foreground">No supervisees assigned.</p>}
    </section>
  );
}

export default function EmployerOjtPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <EmployerOjtPageContent />
    </Suspense>
  );
}
