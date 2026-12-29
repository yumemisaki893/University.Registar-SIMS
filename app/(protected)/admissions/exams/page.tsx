import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ExamAttendanceButtons, ExamCreateForm } from "@/components/admissions/officer-forms";

async function AdmissionsExamsPageContent() {
  await requireRole("ADMIN", "ADMISSIONS_OFFICER");
  const [exams, cycles] = await Promise.all([
    prisma.entranceExam.findMany({
      orderBy: { examDate: "desc" }, take: 30,
      include: { cycle: { select: { code: true } }, _count: { select: { schedules: true } } },
    }),
    prisma.applicationCycle.findMany({ where: { isActive: true }, orderBy: { opensAt: "desc" }, select: { id: true, code: true } }),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Entrance Exams</h1>
      <ExamCreateForm cycles={cycles} />
      <div className="space-y-3">
        {exams.map((e) => (
          <div key={e.id} className="rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{e.name}</span>
              <Badge variant="outline">{e.cycle.code}</Badge>
              {e.resultsReleasedAt ? <Badge>scores released</Badge> : <Badge variant="secondary">registration open</Badge>}
              <span className="text-muted-foreground">{e.examDate.toISOString().slice(0, 10)} · {e.venue} · {e.registeredCount}/{e.capacity} · passing {e.passingScore}/{e.maxScore}</span>
              <Link className="ml-auto underline" href={`/admissions/exams/${e.id}/scores`}>Score entry</Link>
            </div>
            <ExamRoster examId={e.id} />
          </div>
        ))}
        {exams.length === 0 && <p className="text-sm text-muted-foreground">No exams yet.</p>}
      </div>
    </section>
  );
}

async function ExamRoster({ examId }: { examId: string }) {
  const rows = await prisma.entranceExamSchedule.findMany({
    where: { examId },
    orderBy: { seatNumber: "asc" },
    take: 100,
    include: { application: { include: { applicant: { select: { firstName: true, lastName: true } } } } },
  });
  if (!rows.length) return <p className="mt-2 text-xs text-muted-foreground">No registrants yet.</p>;
  return (
    <ul className="mt-2 divide-y text-xs">
      {rows.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center gap-2 py-1.5">
          <span className="font-mono">{s.seatNumber ?? "—"}</span>
          <span>{s.application.applicant.lastName}, {s.application.applicant.firstName}</span>
          <span className="text-muted-foreground">{s.application.applicationNumber}</span>
          {s.attended === true && <Badge>present</Badge>}
          {s.noShow && <Badge variant="destructive">no-show</Badge>}
          <span className="ml-auto"><ExamAttendanceButtons examId={examId} applicationId={s.applicationId} attended={s.attended} /></span>
        </li>
      ))}
    </ul>
  );
}

export default function AdmissionsExamsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AdmissionsExamsPageContent />
    </Suspense>
  );
}
