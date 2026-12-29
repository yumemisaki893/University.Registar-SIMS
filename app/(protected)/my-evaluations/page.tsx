import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { EvaluationForm, type EvalItem } from "@/components/evaluation/evaluation-form";

async function MyEvaluationsPageContent() {
  const actor = await requireUser();
  const me = actor.role === "STUDENT"
    ? await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } })
    : null;
  const studentId = me?.linkedStudentId ?? null;
  if (!studentId) return <p className="text-sm text-muted-foreground">No linked student record.</p>;

  const now = new Date();
  const period = await prisma.facultyEvaluationPeriod.findFirst({
    where: { isActive: true, opensAt: { lte: now }, closesAt: { gte: now } },
    orderBy: { opensAt: "desc" },
  });
  if (!period) {
    return (
      <section className="space-y-3">
        <h1 className="text-xl font-semibold">My Evaluations</h1>
        <p className="text-sm text-muted-foreground">No active evaluation period right now.</p>
      </section>
    );
  }
  const instrument = period.instrumentJson as { version?: string; items?: EvalItem[] } | null;
  const items = instrument?.items ?? [];
  const enrollments = await prisma.enrollment.findMany({
    where: { studentId, softDeleted: false, section: { facultyId: { not: null } } },
    include: { section: { include: { subject: true, faculty: true } } },
  });
  const responses = await prisma.facultyEvaluationResponse.findMany({ where: { periodId: period.id, studentId }, select: { sectionId: true } });
  const doneSections = new Set(responses.map((r) => r.sectionId));

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Evaluate Your Teachers</h1>
      <p className="text-sm text-muted-foreground">
        Period {period.opensAt.toISOString().slice(0, 10)} → {period.closesAt.toISOString().slice(0, 10)} ·{" "}
        {doneSections.size} of {enrollments.length} done. Responses are anonymous — your identity is never shown to faculty.
      </p>
      <div className="space-y-3">
        {enrollments.map((e) => {
          const done = doneSections.has(e.sectionId);
          return (
            <div key={e.id} className="rounded-md border p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">{e.section.subject.code} {e.section.sectionCode}</span>
                <span className="text-muted-foreground">{e.section.subject.title} — {e.section.faculty?.lastName ?? "TBA"}</span>
                {done ? <Badge>submitted</Badge> : <Badge variant="secondary">pending</Badge>}
              </div>
              {!done && <div className="mt-2"><EvaluationForm periodId={period.id} sectionId={e.sectionId} items={items} /></div>}
            </div>
          );
        })}
        {enrollments.length === 0 && <p className="text-sm text-muted-foreground">You have no sections with assigned faculty this term.</p>}
      </div>
      <Link className="text-sm underline" href="/my-degree">Back to degree progress</Link>
    </section>
  );
}

export default function MyEvaluationsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyEvaluationsPageContent />
    </Suspense>
  );
}
