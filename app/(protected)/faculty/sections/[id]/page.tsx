import { Suspense } from "react";
import { getCurrentFaculty, computeSectionGrades } from "@/lib/faculty/actions";
import { prisma } from "@/lib/prisma";
import { ForbiddenBoundary } from "@/components/layout/forbidden";
import { SectionWorkspace } from "@/components/faculty/section-workspace";

async function FacultySectionPageContent({ params }: PageProps<"/faculty/sections/[id]">) {
  const { id } = await params;
  const faculty = await getCurrentFaculty().catch(() => null);
  const section = await prisma.section.findUnique({
    where: { id },
    include: { subject: true, term: true },
  });
  if (!section) return <p className="text-sm text-destructive">Section not found.</p>;
  const isStaff = faculty === null; // getCurrentFaculty throws for non-faculty; staff handled below via session role
  void isStaff;
  const { getCurrentUser } = await import("@/lib/auth/session");
  const user = await getCurrentUser();
  const isStaffRole = user?.role === "ADMIN" || user?.role === "REGISTRAR";
  if (!isStaffRole && (!faculty || section.facultyId !== faculty.id)) {
    return <ForbiddenBoundary forbidden error={new Error("This section is not assigned to you.")} />;
  }

  const [enrollments, assessments, computed] = await Promise.all([
    prisma.enrollment.findMany({
      where: { sectionId: id, softDeleted: false, status: { in: ["ENROLLED", "COMPLETED", "PENDING"] } },
      orderBy: { student: { lastName: "asc" } },
      include: { student: true },
    }),
    prisma.assessment.findMany({ where: { sectionId: id }, orderBy: { createdAt: "asc" }, include: { scores: true } }),
    computeSectionGrades(id).catch(() => []),
  ]);

  const scores: Record<string, Record<string, string>> = {};
  for (const a of assessments) {
    scores[a.id] = {};
    for (const s of a.scores) scores[a.id]![s.studentId] = s.rawScore === null ? "" : String(s.rawScore);
  }
  const mappings = (section.subject.outcomeMappingsJson as { courseOutcome: string }[] | null) ?? [];
  const courseOutcomes = mappings.map((m) => m.courseOutcome);

  return (
    <SectionWorkspace
      sectionId={id}
      subjectCode={section.subject.code}
      subjectTitle={section.subject.title}
      program={section.subject.program}
      courseOutcomes={courseOutcomes}
      gradeLocked={section.gradeLocked || section.term.gradesLocked}
      termEnded={section.term.endDate < new Date()}
      roster={enrollments.map((e) => ({
        enrollmentId: e.id,
        studentId: e.studentId,
        studentNumber: e.student.studentId,
        name: `${e.student.lastName}, ${e.student.firstName}`,
        program: e.student.program,
        yearLevel: e.student.yearLevel,
        photoUrl: e.student.photoUrl,
        status: e.status,
        grade: e.grade,
      }))}
      assessments={assessments.map((a) => ({
        id: a.id,
        title: a.title,
        category: a.category,
        maxScore: a.maxScore,
        weightPercent: a.weightPercent,
        outcomeCodes: (Array.isArray(a.outcomeMappingsJson) ? a.outcomeMappingsJson : []) as string[],
        dueAt: a.dueAt?.toISOString() ?? null,
      }))}
      scores={scores}
      computed={computed.map((c) => ({ enrollmentId: c.enrollmentId, grade: c.grade, percent: c.percent }))}
    />
  );
}

export default function FacultySectionPage(props: Parameters<typeof FacultySectionPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <FacultySectionPageContent {...props} />
    </Suspense>
  );
}
