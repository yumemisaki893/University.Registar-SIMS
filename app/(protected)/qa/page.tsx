import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { AssignRoleForm, EndAssignmentButton } from "@/components/qa/forms";
import { getProgramsForChair } from "@/lib/qa/assignments";

async function QaLandingPageContent() {
  const user = await requireRole("ADMIN", "QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "REGISTRAR");
  const isQA = user.role === "ADMIN" || user.role === "QUALITY_ASSURANCE_OFFICER";
  const faculty = await prisma.faculty.findFirst({ where: { userId: user.id }, select: { id: true } }).catch(() => null);
  const myPrograms = faculty ? await getProgramsForChair(faculty.id) : [];
  const chairScope = user.role === "PROGRAM_CHAIR" ? myPrograms : null;

  const [assignments, myReqs, cycles, reviews, revisions, ciActive] = await Promise.all([
    isQA
      ? prisma.programAssignment.findMany({ where: { isActive: true }, orderBy: { program: "asc" }, include: { faculty: { select: { firstName: true, lastName: true } } }, take: 100 }).catch(() => [])
      : Promise.resolve([]),
    prisma.accreditationCycleRequirement.findMany({
      where: { assignedToId: user.id },
      include: { cycle: { select: { cycleLabel: true, status: true } }, requirement: { select: { code: true, statement: true } } },
      take: 50,
    }).catch(() => []),
    prisma.accreditationCycle.findMany({
      where: chairScope ? { program: { in: chairScope } } : {},
      orderBy: { visitAt: "asc" },
      take: 20,
      include: { body: { select: { code: true } }, _count: { select: { requirements: true } } },
    }).catch(() => []),
    prisma.programReview.findMany({
      where: chairScope ? { program: { in: chairScope } } : {},
      orderBy: { createdAt: "desc" }, take: 10,
    }).catch(() => []),
    prisma.curriculumRevision.findMany({
      where: chairScope ? { program: { in: chairScope } } : {},
      orderBy: { initiatedAt: "desc" }, take: 10,
    }).catch(() => []),
    prisma.continuousImprovementCycle.count({ where: { cycleStatus: { not: "CLOSED" }, ...(chairScope ? { program: { in: chairScope } } : {}) } }).catch(() => 0),
  ]);
  const facultyList = isQA
    ? await prisma.faculty.findMany({ where: { isActive: true }, orderBy: { lastName: "asc" }, select: { id: true, firstName: true, lastName: true }, take: 200 }).catch(() => [])
    : [];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Quality Assurance</h1>
        <Badge variant="outline">{user.role}</Badge>
        {chairScope && <Badge>Programs: {chairScope.join(", ") || "none assigned"}</Badge>}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Link href="/admin/accreditation" className="rounded-md border p-3 hover:bg-accent">
          <p className="text-2xl font-semibold">{cycles.length}</p>
          <p className="text-sm text-muted-foreground">Accreditation cycles</p>
        </Link>
        <Link href="/qa/program-reviews" className="rounded-md border p-3 hover:bg-accent">
          <p className="text-2xl font-semibold">{reviews.length}</p>
          <p className="text-sm text-muted-foreground">Recent program reviews</p>
        </Link>
        <Link href="/qa/ci-cycles" className="rounded-md border p-3 hover:bg-accent">
          <p className="text-2xl font-semibold">{ciActive}</p>
          <p className="text-sm text-muted-foreground">Open CI cycles</p>
        </Link>
      </div>

      <div>
        <h2 className="font-semibold">My assigned requirements ({myReqs.length})</h2>
        <div className="mt-1 space-y-1">
          {myReqs.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
              <Link className="underline" href={`/admin/accreditation/${r.cycleId}`}>{r.cycle.cycleLabel}</Link>
              <span className="font-mono">{r.requirement.code}</span>
              <Badge variant="secondary">{r.status}</Badge>
              <span className="text-muted-foreground">{r.requirement.statement.slice(0, 90)}…</span>
            </div>
          ))}
          {myReqs.length === 0 && <p className="text-sm text-muted-foreground">Nothing assigned to you right now.</p>}
        </div>
      </div>

      {isQA && (
        <div className="space-y-3">
          <h2 className="font-semibold">Program assignments</h2>
          <AssignRoleForm faculty={facultyList.map((f) => ({ id: f.id, name: `${f.lastName}, ${f.firstName}` }))} />
          <div className="space-y-1">
            {assignments.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
                <span className="font-medium">{a.faculty.lastName}, {a.faculty.firstName}</span>
                <Badge variant="outline">{a.role}</Badge>
                <span>{a.program}</span>
                <span className="ml-auto"><EndAssignmentButton assignmentId={a.id} /></span>
              </div>
            ))}
            {assignments.length === 0 && <p className="text-sm text-muted-foreground">No active assignments.</p>}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 text-sm">
        {[
          ["/admin/accreditation", "Accreditation cycles"],
          ["/qa/program-reviews", "Program reviews"],
          ["/qa/curriculum-revisions", "Curriculum revisions"],
          ["/qa/ci-cycles", "CI cycles"],
          ["/admin/evidence", "Evidence library"],
          ["/executive", "Executive dashboard"],
          ["/research", "Institutional research"],
        ].map(([href, label]) => (
          <Link key={href} href={href} className="rounded-md border px-3 py-1.5 hover:bg-accent">{label}</Link>
        ))}
      </div>
      <div className="space-y-1">
        <h2 className="font-semibold">Recent revisions</h2>
        {revisions.map((r) => (
          <p key={r.id} className="text-sm"><Link className="underline" href="/qa/curriculum-revisions">{r.revisionCode}</Link> · {r.program} · <Badge variant="outline">{r.status}</Badge></p>
        ))}
      </div>
    </section>
  );
}

export default function QaLandingPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <QaLandingPageContent />
    </Suspense>
  );
}
