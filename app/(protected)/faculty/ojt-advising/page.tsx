import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ForbiddenBoundary } from "@/components/layout/forbidden";
import { DailyLogReviewButtons, ScheduleVisitButton, SiteVisitForm } from "@/components/phase13/forms";
import { getPendingLogsForFaculty } from "@/lib/ojt/actions";

async function FacultyOjtAdvisingPageContent() {
  const user = await requireRole("FACULTY", "ADMIN");
  const faculty = await prisma.faculty.findFirst({ where: { userId: user.id }, select: { id: true } }).catch(() => null);
  if (!faculty && user.role !== "ADMIN") {
    return <ForbiddenBoundary forbidden error={new Error("No faculty record linked.")} />;
  }
  const [placements, pendingLogs] = await Promise.all([
    prisma.ojtPlacement.findMany({
      where: user.role === "ADMIN" ? {} : { facultyAdviserId: faculty!.id },
      include: { student: { select: { studentId: true, lastName: true, firstName: true } }, company: { select: { name: true } } },
      orderBy: { proposedAt: "desc" },
      take: 50,
    }).catch(() => []),
    getPendingLogsForFaculty().catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">OJT Advising</h1>
      <div className="space-y-2">
        <h2 className="font-semibold">Logs awaiting faculty review ({pendingLogs.length})</h2>
        {pendingLogs.map((l) => (
          <div key={String(l.id)} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span>{String(l.logDate).slice(0, 10)} · {String(l.tasksAccomplished)}</span>
            <span className="ml-auto"><DailyLogReviewButtons logId={String(l.id)} /></span>
          </div>
        ))}
        {pendingLogs.length === 0 && <p className="text-sm text-muted-foreground">Queue clear.</p>}
      </div>
      <div className="space-y-3">
        {placements.map((p) => (
          <div key={p.id} className="space-y-2 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{p.student.lastName}, {p.student.firstName} ({p.student.studentId})</span>
              <Badge>{p.status}</Badge>
              <span className="text-muted-foreground">{p.company.name} · {p.completedHours}/{p.expectedHours}h</span>
              <span className="ml-auto"><ScheduleVisitButton placementId={p.id} /></span>
            </div>
            <SiteVisitForm placementId={p.id} />
          </div>
        ))}
        {placements.length === 0 && <p className="text-sm text-muted-foreground">No advisee placements.</p>}
      </div>
    </section>
  );
}

export default function FacultyOjtAdvisingPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <FacultyOjtAdvisingPageContent />
    </Suspense>
  );
}
