import { Suspense } from "react";
import { getCurrentFaculty, computeSectionGrades } from "@/lib/faculty/actions";
import { getSectionAttendanceSummary } from "@/lib/attendance/actions";
import { prisma } from "@/lib/prisma";
import { ForbiddenBoundary } from "@/components/layout/forbidden";
import { AttendanceWorkspace, type RosterRow, type SessionRow, type SummaryRow } from "@/components/attendance/attendance-workspace";
import { getCurrentUser } from "@/lib/auth/session";

async function FacultyAttendancePageContent({ params }: PageProps<"/faculty/sections/[id]/attendance">) {
  const { id } = await params;
  const user = await getCurrentUser();
  const faculty = user?.role === "FACULTY" ? await getCurrentFaculty().catch(() => null) : null;
  const section = await prisma.section.findUnique({ where: { id }, include: { term: true, subject: true } });
  if (!section) return <p className="text-sm text-destructive">Section not found.</p>;
  const isStaff = user?.role === "ADMIN" || user?.role === "REGISTRAR";
  if (!isStaff && (!faculty || section.facultyId !== faculty.id)) {
    return <ForbiddenBoundary forbidden error={new Error("This section is not assigned to you.")} />;
  }
  void computeSectionGrades;
  const [enrollments, sessions, summaryRes] = await Promise.all([
    prisma.enrollment.findMany({
      where: { sectionId: id, softDeleted: false, status: { in: ["ENROLLED", "COMPLETED", "PENDING"] } },
      orderBy: { student: { lastName: "asc" } },
      include: { student: { select: { id: true, studentId: true, firstName: true, lastName: true } } },
    }),
    prisma.attendanceSession.findMany({ where: { sectionId: id, deletedAt: null }, orderBy: { sessionDate: "desc" }, take: 100 }),
    getSectionAttendanceSummary(id).catch(() => null),
  ]);
  const roster: RosterRow[] = enrollments.map((e) => ({
    enrollmentId: e.id,
    studentId: e.studentId,
    studentNumber: e.student.studentId,
    name: `${e.student.lastName}, ${e.student.firstName}`,
  }));
  const sessionRows: SessionRow[] = sessions.map((s) => ({
    id: s.id,
    date: s.sessionDate.toISOString().slice(0, 10),
    type: s.sessionType,
    topic: s.topic,
    start: s.startTime.toISOString().slice(11, 16),
    end: s.endTime.toISOString().slice(11, 16),
  }));
  const summary = (summaryRes?.ok ? summaryRes.data : []) as unknown as SummaryRow[];

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Attendance — {section.subject.code} {section.sectionCode}</h1>
      <AttendanceWorkspace sectionId={id} roster={roster} initialSessions={sessionRows} summary={summary} locked={section.gradeLocked || section.term.gradesLocked} />
    </section>
  );
}

export default function FacultyAttendancePage(props: Parameters<typeof FacultyAttendancePageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <FacultyAttendancePageContent {...props} />
    </Suspense>
  );
}
