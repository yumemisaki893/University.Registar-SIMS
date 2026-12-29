import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { OverrideClient } from "@/components/admin/override-client";

async function OverridesPageContent() {
  await requireRole("ADMIN");
  const [students, sections, enrollments] = await Promise.all([
    prisma.student.findMany({ where: { softDeleted: false }, orderBy: { lastName: "asc" }, select: { id: true, studentId: true, firstName: true, lastName: true } }),
    prisma.section.findMany({
      where: { isActive: true },
      orderBy: [{ term: { startDate: "desc" } }, { subject: { code: "asc" } }],
      include: { subject: { select: { code: true } }, term: { select: { code: true } } },
    }),
    prisma.enrollment.findMany({
      where: { softDeleted: false },
      orderBy: { enrolledAt: "desc" },
      take: 50,
      include: { student: { select: { studentId: true, lastName: true, firstName: true } }, section: { include: { subject: true } }, term: true },
    }),
  ]);

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Enrollment Overrides</h1>
      <OverrideClient
        students={students.map((s) => ({ id: s.id, label: `${s.lastName}, ${s.firstName} (${s.studentId})` }))}
        sections={sections.map((s) => ({
          id: s.id,
          label: `${s.subject.code} ${s.sectionCode} · ${s.term.code} · ${s.enrolledCount}/${s.capacity}`,
          termId: s.termId,
        }))}
      />
      <div className="space-y-2">
        <h2 className="font-semibold">Recent enrollments</h2>
        {enrollments.map((e) => (
          <div key={e.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{e.student.lastName}, {e.student.firstName} ({e.student.studentId})</span>
            <span>{e.section.subject.code} {e.section.sectionCode} · {e.term.code}</span>
            <Badge variant="outline">{e.status}</Badge>
            <span className="text-muted-foreground">
              by {e.createdById.slice(0, 8)} · {e.enrolledAt.toISOString().slice(0, 10)}
              {e.gradeRemarks ? ` · “${e.gradeRemarks}”` : ""}
            </span>
          </div>
        ))}
        {enrollments.length === 0 && <p className="text-sm text-muted-foreground">No enrollments yet.</p>}
      </div>
    </section>
  );
}

export default function OverridesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <OverridesPageContent />
    </Suspense>
  );
}
