import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ExamAttemptForm, ReviewEnrollButton } from "@/components/continuing/forms";
import { resolveMyCEStudent } from "@/lib/continuing/students";

async function MyCELicensurePageContent() {
  const actor = await requireRole("STUDENT", "CE_ADMINISTRATOR", "PRC_LIAISON", "ADMIN");
  const ce = await resolveMyCEStudent().catch(() => null);
  const student = actor.role === "STUDENT"
    ? await prisma.student.findFirst({ where: { linkedUser: { id: actor.id } }, select: { id: true } }).catch(() => null)
    : null;
  const [attempts, reviews, programs] = await Promise.all([
    student ? prisma.licensureExamAttempt.findMany({ where: { studentId: student.id }, orderBy: { examDate: "desc" }, include: { licensureProgram: { select: { prcExamName: true, licenseAbbreviation: true } } } }).catch(() => []) : Promise.resolve([]),
    prisma.licensureReviewProgram.findMany({ where: { status: { in: ["OPEN", "PLANNED"] } }, take: 20 }).catch(() => []),
    prisma.licensureProgram.findMany({ where: { isActive: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Licensure</h1>
      {ce && (
        <p className="text-sm text-muted-foreground">
          PRC renewal countdown: check your CPD log — unverified units do not count toward renewal.
        </p>
      )}
      {student && (
        <>
          <ExamAttemptForm studentId={student.id} programs={programs.map((p) => ({ id: p.id, prcExamName: p.prcExamName }))} />
          <div className="space-y-2">
            {attempts.map((a) => (
              <div key={a.id} className="space-y-1 rounded-md border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{a.licensureProgram.prcExamName}</span>
                  <Badge variant={a.result === "PASSED" ? "default" : "secondary"}>{a.result}</Badge>
                  <span className="text-muted-foreground">{a.examDate.toISOString().slice(0, 10)}{a.overallRating !== null ? ` · ${a.overallRating}` : ""}{a.licenseNumber ? ` · License ${a.licenseNumber}` : ""}{a.licenseExpiresAt ? ` · expires ${a.licenseExpiresAt.toISOString().slice(0, 10)}` : ""}</span>
                </div>
                {a.ratingBreakdownJson ? <p className="text-muted-foreground">{JSON.stringify(a.ratingBreakdownJson)}</p> : null}
              </div>
            ))}
            {attempts.length === 0 && <p className="text-sm text-muted-foreground">No exam attempts yet.</p>}
          </div>
        </>
      )}
      {!student && <p className="text-sm text-muted-foreground">Licensure exam attempts are tracked against your degree Student record. Link your CE account with your student record via the CE office to see attempts here.</p>}
      <h2 className="text-lg font-semibold">Open board review programs</h2>
      <div className="space-y-2">
        {reviews.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{r.name}</span>
            <span className="text-muted-foreground">{r.provider} · {r.startDate.toISOString().slice(0, 10)} – {r.endDate.toISOString().slice(0, 10)}</span>
            {student && <ReviewEnrollButton studentId={student.id} reviewProgramId={r.id} />}
          </div>
        ))}
        {reviews.length === 0 && <p className="text-sm text-muted-foreground">No open review programs.</p>}
      </div>
    </section>
  );
}

export default function MyCELicensurePage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyCELicensurePageContent />
    </Suspense>
  );
}
