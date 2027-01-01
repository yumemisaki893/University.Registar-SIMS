import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth/session";
import { ForbiddenBoundary } from "@/components/layout/forbidden";
import { EnrollClient, EnrollFlowchart, type CompletedSubject, type EnrollableSection, type ExistingEnrollment } from "@/components/enrollment/enroll-client";
import type { ScheduleSlotLike } from "@/lib/enrollment/conflicts";
import { canManageEnrollmentFlowchart } from "@/lib/enrollment/flowchart-access";
import { FlowchartManager } from "@/components/enrollment/flowchart-manager";


const blockedWindowInfo = { open: false, closesAt: null, maxUnits: 24, minUnits: 12, allowOverload: false, overloadMaxUnits: null };

function BlockedFlowchart({ reason, message }: { reason: string; message: string }) {
  return (
    <section className="space-y-4">
      <EnrollFlowchart
        windowInfo={blockedWindowInfo}
        cartCount={0}
        totalUnits={0}
        existingCount={0}
        justEnrolled={false}
        blockedReason={reason}
      />
      <p className="text-sm text-muted-foreground">{message}</p>
    </section>
  );
}

async function EnrollPageContent({ searchParams }: PageProps<"/enroll">) {
  const user = await getCurrentUser();
  if (!user) return <ForbiddenBoundary forbidden />;

  const sp = await searchParams;
  const requestedStudentId = typeof sp?.studentId === "string" ? sp.studentId : undefined;

  let studentRecordId: string | null = null;
  if (user.role === "STUDENT") {
    const me = await prisma.user.findUnique({ where: { id: user.id }, select: { linkedStudentId: true } });
    studentRecordId = me?.linkedStudentId ?? null;
  } else if (requestedStudentId) {
    studentRecordId = requestedStudentId;
  }

  const term = await prisma.term.findFirst({ where: { active: true } });
  if (!term) {
    return <BlockedFlowchart reason="No active term" message="No active term. An administrator must set one — once a term opens, you can pick subjects below." />;
  }
  const window = await prisma.enrollmentWindow.findUnique({ where: { termId: term.id } });
  const now = new Date();
  const windowOpen = !!window && term.enrollmentOpen && window.opensAt <= now && now <= window.closesAt;
  const managerSettings = window
    ? { enabled: window.flowchartEnabled, title: window.flowchartTitle, note: window.flowchartNote }
    : null;
  if (!studentRecordId) {
    return (
      <div className="space-y-4">
        {canManageEnrollmentFlowchart(user.role) && window && (
          <FlowchartManager termId={term.id} initial={managerSettings!} />
        )}
        <BlockedFlowchart
        reason={user.role === "STUDENT" ? "No linked student record" : "Select a student to enroll"}
        message={
          user.role === "STUDENT"
            ? "Your login is not linked to a student record yet. Ask the Registrar to link your account, then you can enroll here."
            : "Staff: use Admin → Overrides to enroll on behalf, or append ?studentId=<record id> to enroll a specific student here."
        }
        />
      </div>
    );
  }


  const [sectionRows, completedRows, existingRows] = await Promise.all([
    prisma.section.findMany({
      where: { termId: term.id, isActive: true, subject: { isActive: true } },
      include: { subject: { include: { prerequisites: { include: { prereqSubject: true } } } } },
      orderBy: [{ subject: { code: "asc" } }, { sectionCode: "asc" }],
    }),
    prisma.enrollment.findMany({
      where: { studentId: studentRecordId, status: "COMPLETED", softDeleted: false },
      include: { section: { include: { subject: true } } },
    }),
    prisma.enrollment.findMany({
      where: { studentId: studentRecordId, termId: term.id, softDeleted: false, status: { in: ["ENROLLED", "PENDING"] } },
      include: { section: { include: { subject: true } } },
    }),
  ]);

  const sections: EnrollableSection[] = sectionRows.map((s) => ({
    sectionId: s.id,
    subjectId: s.subjectId,
    code: s.subject.code,
    title: s.subject.title,
    units: s.subject.units,
    program: s.subject.program,
    yearLevel: s.subject.yearLevel,
    termOffered: s.subject.termOffered,
    sectionCode: s.sectionCode,
    instructor: s.instructor,
    room: s.room,
    schedule: s.scheduleJson as unknown as ScheduleSlotLike[],
    seatsLeft: Math.max(0, s.capacity - s.enrolledCount),
    capacity: s.capacity,
    prerequisites: s.subject.prerequisites.map((p) => ({
      prereqSubjectId: p.prereqSubjectId,
      prereqSubjectCode: p.prereqSubject.code,
      minGrade: p.minGrade,
      isCorequisite: p.isCorequisite,
    })),
  }));
  const completed: CompletedSubject[] = completedRows.map((e) => ({
    subjectId: e.section.subjectId,
    subjectCode: e.section.subject.code,
    grade: e.grade,
  }));
  const existing: ExistingEnrollment[] = existingRows.map((e) => ({
    sectionId: e.sectionId,
    subjectId: e.section.subjectId,
    subjectCode: e.section.subject.code,
    units: e.section.subject.units,
    schedule: e.section.scheduleJson as unknown as ScheduleSlotLike[],
  }));

  return (
    <section className="space-y-4">
      <div className="rounded-md border p-4">
        <h1 className="text-xl font-semibold">{term.label}</h1>
        <p className="text-sm text-muted-foreground">
          {windowOpen
            ? `Enrollment window is open — closes ${window?.closesAt.toISOString().slice(0, 16).replace("T", " ")}.`
            : window
              ? `Enrollment window ${now < window.opensAt ? "opens" : "closed"} (${window.opensAt.toISOString().slice(0, 10)} → ${window.closesAt.toISOString().slice(0, 10)}).`
              : "No enrollment window configured for this term."}
        </p>
      </div>
      {canManageEnrollmentFlowchart(user.role) && window && (
        <FlowchartManager termId={term.id} initial={managerSettings!} />
      )}
      <EnrollClient
        studentId={studentRecordId}
        termId={term.id}
        termLabel={term.label}
        windowInfo={{
          open: windowOpen,
          closesAt: window?.closesAt.toISOString() ?? null,
          maxUnits: window?.maxUnits ?? 24,
          minUnits: window?.minUnits ?? 12,
          allowOverload: window?.allowOverload ?? false,
          overloadMaxUnits: window?.overloadMaxUnits ?? null,
        }}
        canManageFlowchart={canManageEnrollmentFlowchart(user.role)}
        flowchartSettings={
          window
            ? { enabled: window.flowchartEnabled, title: window.flowchartTitle, note: window.flowchartNote }
            : null
        }
        sections={sections}
        completed={completed}
        existing={existing}
      />
    </section>
  );
}

export default function EnrollPage(props: Parameters<typeof EnrollPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <EnrollPageContent {...props} />
    </Suspense>
  );
}
