import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import {
  ExamResultForm, LicensureProgramForm, NotifyPassersButton, ReviewAttendanceForm, ReviewProgramForm,
} from "@/components/continuing/forms";
import { getProgramBoardPerformance } from "@/lib/licensure/tracking";

async function CELicensurePageContent() {
  await requireRole("CE_ADMINISTRATOR", "PRC_LIAISON", "BOARD_REVIEW_COORDINATOR", "ADMIN");
  const [programs, attempts, reviews] = await Promise.all([
    prisma.licensureProgram.findMany({ orderBy: { program: "asc" }, take: 50 }),
    prisma.licensureExamAttempt.findMany({
      orderBy: { examDate: "desc" },
      take: 100,
      include: {
        student: { select: { firstName: true, lastName: true, studentId: true } },
        licensureProgram: { select: { prcExamName: true, licenseAbbreviation: true } },
      },
    }),
    prisma.licensureReviewProgram.findMany({
      orderBy: { startDate: "desc" },
      take: 50,
      include: { reviewEnrollments: { take: 100, include: { student: { select: { firstName: true, lastName: true, studentId: true } } } } },
    }),
  ]);
  const performances = await Promise.all(programs.map((p) => getProgramBoardPerformance(p.id).catch(() => null)));
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Professional Licensure</h1>
      <LicensureProgramForm />
      <div className="space-y-3">
        {programs.map((p, i) => {
          const perf = performances[i] as { attempts?: number; passed?: number; passingRate?: number | null; firstTimeTakers?: { attempts: number; passingRate: number | null }; repeaters?: { attempts: number; passingRate: number | null } } | null;
          return (
            <div key={p.id} className="space-y-1 rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{p.prcExamName}</span>
                <Badge variant="outline">{p.licenseAbbreviation}</Badge>
                <Badge variant="secondary">{p.prcBoard}</Badge>
              </div>
              <p className="text-muted-foreground">{p.program} · {p.examFrequency} · Exam months: {JSON.stringify(p.typicalExamMonthsJson)}</p>
              {perf && <p className="text-muted-foreground">Board performance: {perf.passed ?? 0}/{perf.attempts ?? 0} passed ({perf.passingRate ?? "—"}%) · First-time: {perf.firstTimeTakers?.attempts ?? 0} ({perf.firstTimeTakers?.passingRate ?? "—"}%) · Repeaters: {perf.repeaters?.attempts ?? 0} ({perf.repeaters?.passingRate ?? "—"}%)</p>}
            </div>
          );
        })}
      </div>

      <h2 className="pt-2 text-lg font-semibold">Exam attempts & results</h2>
      <div className="space-y-2">
        {attempts.map((a) => (
          <div key={a.id} className="space-y-2 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{a.student.lastName}, {a.student.firstName} ({a.student.studentId})</span>
              <Badge variant="outline">{a.licensureProgram.prcExamName}</Badge>
              <Badge variant={a.result === "PASSED" ? "default" : a.result === "PENDING" ? "secondary" : "destructive"}>{a.result}</Badge>
              <span className="text-muted-foreground">{a.examDate.toISOString().slice(0, 10)}{a.isFirstTimeTaker ? " · first-time" : " · repeater"}{a.licenseNumber ? ` · License ${a.licenseNumber}` : ""}</span>
              <NotifyPassersButton licensureProgramId={a.licensureProgramId} examDate={a.examDate.toISOString()} />
            </div>
            <ExamResultForm attemptId={a.id} />
          </div>
        ))}
        {attempts.length === 0 && <p className="text-sm text-muted-foreground">No exam attempts recorded.</p>}
      </div>

      <h2 className="pt-2 text-lg font-semibold">Board review programs</h2>
      <ReviewProgramForm programs={programs.map((p) => ({ id: p.id, prcExamName: p.prcExamName }))} />
      <div className="space-y-3">
        {reviews.map((r) => (
          <div key={r.id} className="space-y-2 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{r.name}</span>
              <Badge>{r.status.replace(/_/g, " ")}</Badge>
              <span className="text-muted-foreground">{r.provider} · {r.startDate.toISOString().slice(0, 10)} – {r.endDate.toISOString().slice(0, 10)}{r.capacity ? ` · ${r.reviewEnrollments.length}/${r.capacity}` : ""}</span>
            </div>
            {r.reviewEnrollments.map((e) => (
              <div key={e.id} className="flex flex-wrap items-center gap-2 rounded border p-2">
                <span>{e.student.lastName}, {e.student.firstName} ({e.student.studentId})</span>
                <Badge variant="outline">{e.status}</Badge>
                <span className="text-muted-foreground">{e.attendanceCount} sessions</span>
                <ReviewAttendanceForm enrollmentId={e.id} />
              </div>
            ))}
          </div>
        ))}
        {reviews.length === 0 && <p className="text-sm text-muted-foreground">No review programs yet.</p>}
      </div>
    </section>
  );
}

export default function CELicensurePage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CELicensurePageContent />
    </Suspense>
  );
}
