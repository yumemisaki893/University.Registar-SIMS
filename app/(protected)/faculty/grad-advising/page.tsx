import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ForbiddenBoundary } from "@/components/layout/forbidden";
import { ProposalReviewButtons } from "@/components/phase13/forms";

async function GradAdvisingPageContent() {
  const user = await requireRole("FACULTY", "THESIS_ADVISOR", "ADMIN");
  const faculty = await prisma.faculty.findFirst({ where: { userId: user.id }, select: { id: true, maxThesisLoad: true } }).catch(() => null);
  if (!faculty && user.role !== "ADMIN") {
    return <ForbiddenBoundary forbidden error={new Error("No faculty record linked.")} />;
  }
  const advisees = await prisma.graduateStudent.findMany({
    where: user.role === "ADMIN" ? {} : { adviserId: faculty!.id },
    include: {
      student: { select: { studentId: true, lastName: true, firstName: true } },
      graduateProgram: { select: { code: true } },
      proposals: { where: { status: { in: ["SUBMITTED", "UNDER_REVIEW"] } } },
    },
    take: 50,
  }).catch(() => []);
  const defenses = await prisma.defenseSchedule.findMany({
    where: {
      status: "SCHEDULED",
      ...(user.role !== "ADMIN" ? { graduateStudent: { adviserId: faculty!.id } } : {}),
    },
    orderBy: { scheduledAt: "asc" }, take: 20,
    include: { graduateStudent: { include: { student: { select: { lastName: true } } } } },
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Graduate Advising {faculty ? `(load ${advisees.length}/${faculty.maxThesisLoad})` : ""}</h1>
      <div className="space-y-2">
        {advisees.map((g) => (
          <div key={g.id} className="space-y-1 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Link className="font-medium underline" href={`/grad-studies/students/${g.id}`}>{g.student.lastName}, {g.student.firstName} ({g.student.studentId})</Link>
              <Badge variant="outline">{g.graduateProgram.code}</Badge>
              <Badge>{g.thesisStage.replace(/_/g, " ")}</Badge>
            </div>
            {g.proposals.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-2 border-t pt-2">
                <span>Proposal v{p.version}: {p.title} <Badge variant="secondary">{p.status}</Badge></span>
                <span className="ml-auto"><ProposalReviewButtons proposalId={p.id} /></span>
              </div>
            ))}
          </div>
        ))}
        {advisees.length === 0 && <p className="text-sm text-muted-foreground">No advisees.</p>}
      </div>
      {defenses.length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Upcoming defenses</p>
          {defenses.map((d) => <p key={d.id}>{d.graduateStudent.student.lastName} — {d.defenseType} {d.scheduledAt.toISOString().slice(0, 10)}</p>)}
        </div>
      )}
    </section>
  );
}

export default function GradAdvisingPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <GradAdvisingPageContent />
    </Suspense>
  );
}
