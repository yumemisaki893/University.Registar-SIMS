import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { ScoreGrid } from "@/components/admissions/officer-forms";

async function ExamScoresPageContent({ params }: PageProps<"/admissions/exams/[id]/scores">) {
  await requireRole("ADMIN", "ADMISSIONS_OFFICER");
  const { id } = await params;
  const exam = await prisma.entranceExam.findUnique({ where: { id }, include: { cycle: true } });
  if (!exam) return <p className="text-sm text-destructive">Exam not found.</p>;
  const schedules = await prisma.entranceExamSchedule.findMany({
    where: { examId: id },
    orderBy: { seatNumber: "asc" },
    include: { application: { include: { applicant: { select: { firstName: true, lastName: true } } } } },
  });
  return (
    <section className="space-y-4">
      <div>
        <Link className="inline-flex min-h-11 items-center gap-1 text-sm underline" href="/admissions/exams"><ArrowLeft className="size-4" aria-hidden /> Exams</Link>
        <h1 className="mt-1 text-xl font-semibold">Score entry — {exam.name}</h1>
        <p className="text-sm text-muted-foreground">
          {exam.examDate.toISOString().slice(0, 10)} · {exam.venue} · passing {exam.passingScore}/{exam.maxScore}
          {exam.resultsReleasedAt ? " · results released" : ""}
        </p>
      </div>
      <ScoreGrid
        examId={exam.id}
        rows={schedules.map((s) => ({
          applicationId: s.applicationId,
          label: `${s.application.applicant.lastName}, ${s.application.applicant.firstName} (${s.application.applicationNumber})`,
        }))}
      />
    </section>
  );
}

export default function ExamScoresPage(props: Parameters<typeof ExamScoresPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ExamScoresPageContent {...props} />
    </Suspense>
  );
}
