import { Suspense } from "react";
import Link from "next/link";
import { getCurrentFaculty } from "@/lib/faculty/actions";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function FacultyDashboardPageContent() {
  const faculty = await getCurrentFaculty();
  const activeTerm = await prisma.term.findFirst({ where: { active: true } });
  const sections = await prisma.section.findMany({
    where: { facultyId: faculty.id, ...(activeTerm ? { termId: activeTerm.id } : {}) },
    include: { subject: true, term: true, assessments: true, gradeSubmissions: { where: { status: "PENDING" } } },
  });
  const pendingSubmissions = sections.reduce((n, s) => n + s.gradeSubmissions.length, 0);
  const now = new Date();
  const assessments = sections.flatMap((s) => s.assessments.map((a) => ({ ...a, subjectCode: s.subject.code })));
  const overdue = assessments.filter((a) => a.dueAt && a.dueAt < now).length;
  const upcoming = assessments.filter((a) => a.dueAt && a.dueAt >= now).sort((x, y) => (x.dueAt! < y.dueAt! ? -1 : 1)).slice(0, 5);

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Faculty Portal — {faculty.firstName} {faculty.lastName}</h1>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-md border p-4"><p className="text-sm text-muted-foreground">Sections this term</p><p className="text-2xl font-semibold">{sections.length}</p></div>
        <div className="rounded-md border p-4"><p className="text-sm text-muted-foreground">Pending grade submissions</p><p className="text-2xl font-semibold">{pendingSubmissions}</p></div>
        <div className="rounded-md border p-4"><p className="text-sm text-muted-foreground">Overdue assessments</p><p className="text-2xl font-semibold">{overdue}</p></div>
      </div>
      {upcoming.length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Upcoming due dates</p>
          <ul className="mt-1 list-disc pl-5 text-muted-foreground">
            {upcoming.map((a) => <li key={a.id}>{a.subjectCode} — {a.title} due {a.dueAt?.toISOString().slice(0, 10)}</li>)}
          </ul>
        </div>
      )}
      <div className="space-y-2">
        {sections.map((s) => (
          <Link key={s.id} href={`/faculty/sections/${s.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm hover:bg-accent">
            <span className="font-medium">{s.subject.code} {s.sectionCode}</span>
            <span className="text-muted-foreground">{s.subject.title} · {s.enrolledCount}/{s.capacity}</span>
            {s.gradeLocked ? <Badge variant="destructive">grades submitted</Badge> : <Badge variant="outline">open</Badge>}
          </Link>
        ))}
        {sections.length === 0 && <p className="text-sm text-muted-foreground">No sections assigned for the active term.</p>}
      </div>
    </section>
  );
}

export default function FacultyDashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <FacultyDashboardPageContent />
    </Suspense>
  );
}
