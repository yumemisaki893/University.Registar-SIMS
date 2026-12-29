import { Suspense } from "react";
import { assertParentConsent, logParentView } from "@/lib/parent/actions";
import { prisma } from "@/lib/prisma";
import { ForbiddenBoundary } from "@/components/layout/forbidden";

async function ParentGradesPageContent({ params }: PageProps<"/parent/students/[id]/grades">) {
  const { id } = await params;
  const student = await prisma.student.findFirst({ where: { OR: [{ id }, { studentId: id }] }, select: { id: true, firstName: true, lastName: true } });
  if (!student) return <p className="text-sm text-destructive">Student not found.</p>;
  try {
    await assertParentConsent(student.id, "grades");
  } catch {
    return <ForbiddenBoundary forbidden error={new Error("Consent does not include grades (or was revoked).")} />;
  }
  await logParentView(student.id, "grades");
  const rows = await prisma.enrollment.findMany({
    where: { studentId: student.id, gradeApproved: true, grade: { not: null } },
    orderBy: { enrolledAt: "asc" },
    include: { section: { include: { subject: true } }, term: true },
  });
  return (
    <section className="space-y-3">
      <h1 className="text-xl font-semibold">Grades — {student.lastName}, {student.firstName}</h1>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Term</th><th className="p-2">Subject</th><th className="p-2">Grade</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="p-2">{r.term.code}</td><td className="p-2">{r.section.subject.code} — {r.section.subject.title}</td><td className="p-2 font-medium">{r.grade}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No approved grades yet.</p>}
      </div>
    </section>
  );
}

export default function ParentGradesPage(props: Parameters<typeof ParentGradesPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ParentGradesPageContent {...props} />
    </Suspense>
  );
}
