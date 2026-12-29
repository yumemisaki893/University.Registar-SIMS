import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { GradeCell } from "@/components/admin/grade-cell";

async function RosterPageContent({ params }: PageProps<"/admin/rosters/[sectionId]">) {
  await requireRole("ADMIN", "REGISTRAR");
  const { sectionId } = await params;
  const section = await prisma.section.findUnique({
    where: { id: sectionId },
    include: { subject: true, term: true },
  });
  if (!section) return <p className="text-sm text-destructive">Section not found.</p>;

  const rows = await prisma.enrollment.findMany({
    where: { sectionId, softDeleted: false, status: { in: ["ENROLLED", "COMPLETED", "PENDING"] } },
    orderBy: { student: { lastName: "asc" } },
    include: { student: true },
  });
  const termEnded = section.term.endDate < new Date();

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">
        Roster — {section.subject.code} {section.sectionCode} ({section.term.code})
      </h1>
      <p className="text-sm text-muted-foreground">
        {rows.length} enrolled · capacity {section.capacity} · term {termEnded ? "ended (grades editable)" : "in session (grades locked)"}
      </p>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="p-2">Photo</th><th className="p-2">Student</th><th className="p-2">ID</th><th className="p-2">Status</th><th className="p-2">Grade</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id} className="border-b last:border-0">
                <td className="p-2">
                  {e.student.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={e.student.photoUrl} alt="" className="size-8 rounded-full object-cover" />
                  ) : (
                    <span className="flex size-8 items-center justify-center rounded-full bg-muted text-xs">
                      {e.student.firstName[0]}{e.student.lastName[0]}
                    </span>
                  )}
                </td>
                <td className="p-2">
                  <Link className="underline" href={`/students/${e.studentId}`}>{e.student.lastName}, {e.student.firstName}</Link>
                </td>
                <td className="p-2">{e.student.studentId}</td>
                <td className="p-2"><Badge variant="outline">{e.status}</Badge></td>
                <td className="p-2">
                  {termEnded && e.status === "ENROLLED" ? (
                    <GradeCell enrollmentId={e.id} grade={e.grade} />
                  ) : (
                    e.grade ?? "—"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-4 text-sm text-muted-foreground">No enrollments in this section.</p>}
      </div>
    </section>
  );
}

export default function RosterPage(props: Parameters<typeof RosterPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <RosterPageContent {...props} />
    </Suspense>
  );
}
