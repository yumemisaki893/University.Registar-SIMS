import { Suspense } from "react";
import { assertParentConsent, logParentView } from "@/lib/parent/actions";
import { getStudentAttendance } from "@/lib/attendance/actions";
import { prisma } from "@/lib/prisma";
import { ForbiddenBoundary } from "@/components/layout/forbidden";

async function ParentAttendancePageContent({ params }: PageProps<"/parent/students/[id]/attendance">) {
  const { id } = await params;
  const student = await prisma.student.findFirst({ where: { OR: [{ id }, { studentId: id }] }, select: { id: true, firstName: true, lastName: true } });
  if (!student) return <p className="text-sm text-destructive">Student not found.</p>;
  try {
    await assertParentConsent(student.id, "attendance");
  } catch {
    return <ForbiddenBoundary forbidden error={new Error("Consent does not include attendance (or was revoked).")} />;
  }
  await logParentView(student.id, "attendance");
  const res = await getStudentAttendance(student.id);
  const rows = res.ok ? (res.data as { subjectCode: string; termCode: string; present: number; absent: number; late: number; excused: number; percent: number | null; minimumPercent: number | null }[]) : [];
  return (
    <section className="space-y-3">
      <h1 className="text-xl font-semibold">Attendance — {student.lastName}, {student.firstName}</h1>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Subject</th><th className="p-2">Term</th><th className="p-2">Present</th><th className="p-2">Absent</th><th className="p-2">%</th><th className="p-2">Minimum</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b last:border-0">
                <td className="p-2">{r.subjectCode}</td><td className="p-2">{r.termCode}</td><td className="p-2">{r.present}</td><td className="p-2">{r.absent}</td>
                <td className="p-2">{r.percent === null ? "—" : `${r.percent}%`}</td><td className="p-2">{r.minimumPercent === null ? "—" : `${r.minimumPercent}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No attendance recorded.</p>}
      </div>
    </section>
  );
}

export default function ParentAttendancePage(props: Parameters<typeof ParentAttendancePageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ParentAttendancePageContent {...props} />
    </Suspense>
  );
}
