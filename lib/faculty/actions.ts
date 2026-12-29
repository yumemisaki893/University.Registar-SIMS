"use server";

import { z } from "zod";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { notify, notifyStudent } from "@/lib/notifications/send";
import { transmute, weightedPercent } from "@/lib/faculty/transmutation";
import { assertCampusAccess, assertDepartmentAccess } from "@/lib/governance/scope";
import { evaluateAccess } from "@/lib/security/context";
import type { Role } from "@/generated/prisma/client";
import type { Faculty } from "@/generated/prisma/client";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

class GradesLockedError extends Error {
  readonly code = "GRADES_LOCKED" as const;
  constructor(message = "Grades are locked for this section/term.") {
    super(message);
    this.name = "GradesLockedError";
  }
}

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err && typeof err === "object" && "code" in err && "status" in err && typeof (err as { code: unknown }).code === "string") {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  if (err instanceof GradesLockedError) {
    return { ok: false, error: { code: "GRADES_LOCKED", status: 409, message: err.message } };
  }
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  return toActionError(err);
}

function invalidateGradeCaches(studentIds: string[] = []) {
  revalidateTag("dashboard-stats", "max");
  revalidateTag("obe-attainment", "max");
  revalidateTag("grade-distribution", "max");
  revalidateTag("enrollment-summary", "max");
  for (const id of studentIds) revalidateTag(`obe-attainment-student-${id}`, "max");
}

/** Phase 15: department + campus scope for a section (legacy null departmentId skips dept assert for owners). */
async function assertSectionScope(section: { departmentId?: string | null; campusId?: string | null }, opts?: { legacyNullDeptDeny?: boolean }): Promise<void> {
  const actor = await requireUser();
  const actorLike = { id: actor.id, role: actor.role as Role };
  if (section.departmentId) {
    await assertDepartmentAccess(actorLike, section.departmentId);
  } else if (opts?.legacyNullDeptDeny && !["ADMIN", "REGISTRAR", "REGISTRAR_DIRECTOR"].includes(actor.role)) {
    await assertDepartmentAccess(actorLike, null); // throws DepartmentAccessDeniedError for non-global roles
  }
  if (section.campusId) await assertCampusAccess(actorLike, section.campusId);
}
const GRADE_APPROVER_ROLES = ["ADMIN", "REGISTRAR", "REGISTRAR_DIRECTOR", "DEPARTMENT_REGISTRAR"] as const;

/** Server-only: resolve the linked Faculty record for the signed-in user. */
export async function getCurrentFaculty(): Promise<Faculty> {
  const actor = await requireUser();
  const faculty = await prisma.faculty.findUnique({ where: { userId: actor.id } });
  if (!faculty) throw new ForbiddenError("Your account is not linked to a faculty record.");
  return faculty;
}

/** Faculty may only touch their own sections; Admin/Registrar bypass. */
export async function assertSectionOwnership(sectionId: string): Promise<Faculty | null> {
  const actor = await requireUser();
  if (actor.role === "ADMIN" || actor.role === "REGISTRAR") return null;
  const faculty = await getCurrentFaculty();
  const section = await prisma.section.findUnique({ where: { id: sectionId }, select: { facultyId: true } });
  if (!section) throw new Error("Section not found.");
  if (section.facultyId !== faculty.id) {
    throw new ForbiddenError("This section is not assigned to you.");
  }
  return faculty;
}

async function assertSectionUnlocked(sectionId: string) {
  const section = await prisma.section.findUniqueOrThrow({
    where: { id: sectionId },
    include: { term: true },
  });
  if (section.gradeLocked || section.term.gradesLocked) throw new GradesLockedError();
  return section;
}

// ---------- Faculty admin ----------

const facultyCreateSchema = z.object({
  employeeId: z.string().trim().min(1),
  firstName: z.string().trim().min(1),
  middleName: z.string().trim().optional(),
  lastName: z.string().trim().min(1),
  suffix: z.string().trim().optional(),
  email: z.email(),
  phone: z.string().trim().optional(),
  address: z.string().trim().optional(),
  department: z.string().trim().min(1),
  position: z.string().trim().min(1),
  specialization: z.string().trim().optional(),
  employmentStatus: z.enum(["FULL_TIME", "PART_TIME", "VISITING", "LECTURER"]).default("FULL_TIME"),
  userId: z.string().optional(),
});

export async function createFaculty(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = facultyCreateSchema.parse(input);
    const row = await withAudit(
      { action: "faculty.create", entityType: "Faculty", roles: ["ADMIN"] },
      async (tx) => {
        const created = await tx.faculty.create({ data });
        return { entityId: created.id, value: { id: created.id } };
      },
    );
    return { ok: true, data: row };
  } catch (err) {
    return fail(err);
  }
}

export async function assignFacultyToSection(
  sectionId: string,
  facultyId: string,
): Promise<ActionResult<{ id: string }>> {
  try {
    const before = await prisma.section.findUnique({ where: { id: sectionId } });
    if (!before) throw new Error("Section not found.");
    await withAudit(
      { action: "faculty.assign.section", entityType: "Section", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.section.update({ where: { id: sectionId }, data: { facultyId } });
        return { entityId: sectionId, value: { id: sectionId } };
      },
    );
    return { ok: true, data: { id: sectionId } };
  } catch (err) {
    return fail(err);
  }
}

const facultyProfileSchema = z.object({
  phone: z.string().trim().optional(),
  address: z.string().trim().optional(),
  photoUrl: z.string().url().optional(),
  specialization: z.string().trim().optional(),
});

export async function updateFacultyProfile(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const data = facultyProfileSchema.parse(input);
    if (actor.role === "FACULTY") {
      const faculty = await getCurrentFaculty();
      await withAudit(
        { action: "faculty.update", entityType: "Faculty", roles: ["FACULTY"] },
        async (tx) => {
          await tx.faculty.update({ where: { id: faculty.id }, data });
          return { entityId: faculty.id, value: { id: faculty.id } };
        },
      );
      return { ok: true, data: { id: faculty.id } };
    }
    await requireRole("ADMIN", "REGISTRAR");
    throw new Error("No faculty record in context.");
  } catch (err) {
    return fail(err);
  }
}

// ---------- Assessments & scores ----------

const assessmentSchema = z.object({
  sectionId: z.string().min(1),
  title: z.string().trim().min(1),
  category: z.string().trim().min(1),
  maxScore: z.coerce.number().positive(),
  weightPercent: z.coerce.number().min(0).max(100),
  outcomeMappingsJson: z.array(z.string()).default([]),
  dueAt: z.coerce.date().optional(),
});

export async function createAssessment(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = assessmentSchema.parse(input);
    await assertSectionOwnership(data.sectionId);
    await assertSectionUnlocked(data.sectionId);
    const row = await withAudit(
      { action: "faculty.assessment.create", entityType: "Assessment", roles: ["FACULTY", "ADMIN", "REGISTRAR"] },
      async (tx, actor) => {
        const created = await tx.assessment.create({
          data: { ...data, outcomeMappingsJson: data.outcomeMappingsJson as never, createdById: actor.id },
          select: { id: true },
        });
        return { entityId: created.id, value: { id: created.id } };
      },
    );
    return { ok: true, data: row };
  } catch (err) {
    return fail(err);
  }
}

export async function updateAssessment(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = assessmentSchema.partial().parse(input);
    const assessment = await prisma.assessment.findUniqueOrThrow({ where: { id } });
    await assertSectionOwnership(assessment.sectionId);
    await assertSectionUnlocked(assessment.sectionId);
    await withAudit(
      {
        action: "faculty.assessment.update",
        entityType: "Assessment",
        roles: ["FACULTY", "ADMIN", "REGISTRAR"],
        loadBefore: async () => assessment,
      },
      async (tx) => {
        await tx.assessment.update({
          where: { id },
          data: { ...data, ...(data.outcomeMappingsJson ? { outcomeMappingsJson: data.outcomeMappingsJson as never } : {}) },
        });
        return { entityId: id, value: { id } };
      },
    );
    return { ok: true, data: { id } };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteAssessment(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const assessment = await prisma.assessment.findUniqueOrThrow({ where: { id } });
    await assertSectionOwnership(assessment.sectionId);
    await assertSectionUnlocked(assessment.sectionId);
    await withAudit(
      {
        action: "faculty.assessment.delete",
        entityType: "Assessment",
        roles: ["FACULTY", "ADMIN", "REGISTRAR"],
        loadBefore: async () => assessment,
      },
      async (tx) => {
        await tx.assessment.delete({ where: { id } });
        return { entityId: id, value: { id } };
      },
    );
    return { ok: true, data: { id } };
  } catch (err) {
    return fail(err);
  }
}

const scoresSchema = z.object({
  sectionId: z.string().min(1),
  entries: z.array(z.object({
    assessmentId: z.string().min(1),
    studentId: z.string().min(1),
    rawScore: z.coerce.number().min(0),
    remarks: z.string().trim().optional(),
  })).min(1),
});

export async function saveAssessmentScores(sectionId: string, entries: unknown): Promise<ActionResult<{ saved: number }>> {
  try {
    const data = scoresSchema.parse({ sectionId, entries });
    await assertSectionOwnership(sectionId);
    await assertSectionUnlocked(sectionId);
    const result = await withAudit(
      { action: "grades.scores.save", entityType: "Section", roles: ["FACULTY", "ADMIN", "REGISTRAR"] },
      async (tx, actor) => {
        for (const e of data.entries) {
          await tx.assessmentScore.upsert({
            where: { assessmentId_studentId: { assessmentId: e.assessmentId, studentId: e.studentId } },
            update: { rawScore: e.rawScore, remarks: e.remarks ?? null, recordedById: actor.id, recordedAt: new Date() },
            create: { assessmentId: e.assessmentId, studentId: e.studentId, rawScore: e.rawScore, remarks: e.remarks ?? null, recordedById: actor.id },
          });
        }
        return { entityId: sectionId, value: { saved: data.entries.length } };
      },
    );
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

// ---------- Grade submission lifecycle ----------

export async function computeSectionGrades(sectionId: string) {
  const section = await prisma.section.findUniqueOrThrow({
    where: { id: sectionId },
    include: { subject: true, assessments: true },
  });
  const enrollments = await prisma.enrollment.findMany({
    where: { sectionId, softDeleted: false, status: "ENROLLED" },
    include: { student: { select: { id: true, studentId: true, firstName: true, lastName: true } } },
  });
  const scores = await prisma.assessmentScore.findMany({
    where: { assessment: { sectionId } },
  });
  const byStudent = new Map<string, Map<string, number | null>>();
  for (const s of scores) {
    const m = byStudent.get(s.studentId) ?? new Map();
    m.set(s.assessmentId, s.rawScore);
    byStudent.set(s.studentId, m);
  }
  return enrollments.map((e) => {
    const percent = weightedPercent(
      section.assessments.map((a) => ({ assessmentId: a.id, maxScore: a.maxScore, weightPercent: a.weightPercent })),
      byStudent.get(e.studentId) ?? new Map(),
    );
    return {
      enrollmentId: e.id,
      studentId: e.studentId,
      studentNumber: e.student.studentId,
      name: `${e.student.lastName}, ${e.student.firstName}`,
      previousGrade: e.grade,
      percent,
      grade: percent === null ? null : transmute(percent, section.subject.program),
    };
  });
}

export async function submitGrades(sectionId: string): Promise<ActionResult<{ submissionId: string }>> {
  try {
    await assertSectionOwnership(sectionId);
    const section = await assertSectionUnlocked(sectionId);
    await assertSectionScope(section); // Phase 15 department/campus scope
    if (section.term.endDate >= new Date() && section.term.gradesLocked === false) {
      // Submission is allowed before term end for review prep; approval is what matters.
      // (Phase 3 setGrade required term end; faculty submission may be earlier by design.)
    }
    const computed = await computeSectionGrades(sectionId);
    const missing = computed.filter((c) => c.grade === null);
    if (missing.length > 0) {
      throw new Error(`Cannot submit: ${missing.length} student(s) have incomplete grades (missing scores).`);
    }
    if (computed.length === 0) throw new Error("No enrolled students in this section.");

    const result = await withAudit(
      { action: "grades.submit", entityType: "GradeSubmission", roles: ["FACULTY", "ADMIN", "REGISTRAR"], departmentId: section.departmentId ?? null, campusId: section.campusId ?? null },
      async (tx, actor) => {
        const submission = await tx.gradeSubmission.create({
          data: {
            sectionId,
            termId: section.termId,
            submittedById: actor.id,
            status: "PENDING",
            enrollmentSnapshotJson: computed as never,
          },
          select: { id: true },
        });
        for (const c of computed) {
          await tx.enrollment.update({
            where: { id: c.enrollmentId },
            data: { grade: c.grade, gradeApproved: false, updatedById: actor.id },
          });
        }
        await tx.section.update({
          where: { id: sectionId },
          data: { gradeLocked: true, submittedAt: new Date(), submittedById: actor.id },
        });
        return { entityId: submission.id, value: { submissionId: submission.id } };
      },
    );
    // Notify registrars/admins of the pending submission.
    const reviewers = await prisma.user.findMany({ where: { role: { in: ["ADMIN", "REGISTRAR", "REGISTRAR_DIRECTOR", "DEPARTMENT_REGISTRAR"] } }, select: { id: true } });
    for (const r of reviewers) {
      await notify({
        recipientId: r.id,
        type: "grades.submitted",
        title: "Grades submitted for review",
        body: `Grade submission ${result.submissionId} is pending approval.`,
        linkUrl: "/admin/grade-submissions",
      }).catch(() => undefined);
    }
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function approveGradeSubmission(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const submission = await prisma.gradeSubmission.findUniqueOrThrow({ where: { id } });
    if (submission.status !== "PENDING") throw new Error(`Submission already ${submission.status}.`);
    const section = await prisma.section.findUnique({ where: { id: submission.sectionId }, select: { departmentId: true, campusId: true } }).catch(() => null);
    await assertSectionScope(section ?? {}, { legacyNullDeptDeny: true }); // Phase 15
    const snapshot = submission.enrollmentSnapshotJson as { enrollmentId: string; studentId: string; grade: string }[];
    await withAudit(
      { action: "grades.approve", entityType: "GradeSubmission", roles: [...GRADE_APPROVER_ROLES], departmentId: section?.departmentId ?? null, campusId: section?.campusId ?? null, loadBefore: async () => submission },
      async (tx, actor) => {
        await tx.gradeSubmission.update({
          where: { id },
          data: { status: "APPROVED", approvedById: actor.id, approvedAt: new Date() },
        });
        for (const row of snapshot) {
          await tx.enrollment.update({
            where: { id: row.enrollmentId },
            data: { status: "COMPLETED", gradeApproved: true, updatedById: actor.id },
          });
        }
        return { entityId: id, value: { id } };
      },
    );
    invalidateGradeCaches(snapshot.map((s) => s.studentId));
    // Phase 8: grade approval triggers assessment recompute (units unchanged; discounts/grants may have changed meanwhile).
    {
      const { recomputeIfExists } = await import("@/lib/finance/actions");
      const actorId = submission.approvedById ?? submission.submittedById;
      for (const row of snapshot) {
        await recomputeIfExists(actorId, row.studentId, submission.termId).catch(() => undefined);
      }
    }
    const faculty = await prisma.faculty.findUnique({ where: { userId: submission.submittedById } });
    if (faculty?.userId) {
      await notify({
        recipientId: faculty.userId,
        type: "grades.approved",
        title: "Grades approved",
        body: `Your grade submission for section ${submission.sectionId} was approved.`,
        linkUrl: "/faculty/sections",
        email: true,
      }).catch(() => undefined);
    }
    for (const row of snapshot) {
      await notifyStudent(row.studentId, {
        type: "grades.approved",
        title: "Grades posted",
        body: "Your grades for this term have been approved and are now visible.",
        linkUrl: `/students/${row.studentId}?tab=enrollment`,
      }).catch(() => undefined);
    }
    return { ok: true, data: { id } };
  } catch (err) {
    return fail(err);
  }
}

export async function rejectGradeSubmission(id: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsedReason = z.string().trim().min(1, "A rejection reason is required.").parse(reason);
    const submission = await prisma.gradeSubmission.findUniqueOrThrow({ where: { id } });
    if (submission.status !== "PENDING") throw new Error(`Submission already ${submission.status}.`);
    const section = await prisma.section.findUnique({ where: { id: submission.sectionId }, select: { departmentId: true, campusId: true } }).catch(() => null);
    await assertSectionScope(section ?? {}, { legacyNullDeptDeny: true }); // Phase 15
    const snapshot = submission.enrollmentSnapshotJson as { enrollmentId: string; previousGrade: string | null }[];
    await withAudit(
      { action: "grades.reject", entityType: "GradeSubmission", roles: [...GRADE_APPROVER_ROLES], departmentId: section?.departmentId ?? null, campusId: section?.campusId ?? null, loadBefore: async () => submission },
      async (tx, actor) => {
        await tx.gradeSubmission.update({
          where: { id },
          data: { status: "REJECTED", rejectedAt: new Date(), rejectionNote: parsedReason, approvedById: actor.id },
        });
        for (const row of snapshot) {
          await tx.enrollment.update({
            where: { id: row.enrollmentId },
            data: { grade: row.previousGrade, gradeApproved: false, updatedById: actor.id },
          });
        }
        await tx.section.update({
          where: { id: submission.sectionId },
          data: { gradeLocked: false, submittedAt: null, submittedById: null },
        });
        return { entityId: id, value: { id, reason: parsedReason } };
      },
    );
    const faculty = await prisma.faculty.findFirst({ where: { sections: { some: { id: submission.sectionId } } } });
    if (faculty?.userId) {
      await notify({
        recipientId: faculty.userId,
        type: "grades.rejected",
        title: "Grades rejected — revision needed",
        body: `Your submission was rejected: ${parsedReason}. The section is unlocked for correction.`,
        linkUrl: `/faculty/sections/${submission.sectionId}`,
        email: true,
      }).catch(() => undefined);
    }
    invalidateGradeCaches(snapshot.map((s) => (s as { studentId?: string }).studentId ?? "").filter(Boolean));
    return { ok: true, data: { id } };
  } catch (err) {
    return fail(err);
  }
}

const overrideSchema = z.object({
  enrollmentId: z.string().min(1),
  grade: z.string().trim().min(1),
  reason: z.string().trim().min(1, "An override reason is required."),
});

export async function overrideGrade(enrollmentId: string, grade: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const data = overrideSchema.parse({ enrollmentId, grade, reason });
    const before = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } });
    const overrideSection = await prisma.section.findUnique({ where: { id: before.sectionId }, select: { departmentId: true, campusId: true } }).catch(() => null);
    await assertSectionScope(overrideSection ?? {}); // Phase 15
    await evaluateAccess(await requireUser(), "grades.override", enrollmentId); // Phase 16 zero-trust
    await withAudit(
      {
        action: "grades.override",
        entityType: "Enrollment",
        roles: ["ADMIN"],
        loadBefore: async () => ({ grade: before.grade, gradeApproved: before.gradeApproved }),
      },
      async (tx, actor) => {
        await tx.enrollment.update({
          where: { id: enrollmentId },
          data: { grade: data.grade, gradeApproved: true, status: "COMPLETED", gradeRemarks: data.reason, updatedById: actor.id },
        });
        // Reopen the section's approved submission for re-approval.
        await tx.gradeSubmission.updateMany({
          where: { sectionId: before.sectionId, status: "APPROVED" },
          data: { status: "PENDING", approvedById: null, approvedAt: null },
        });
        return { entityId: enrollmentId, value: { id: enrollmentId, reason: data.reason } };
      },
    );
    invalidateGradeCaches([before.studentId]);
    return { ok: true, data: { id: enrollmentId } };
  } catch (err) {
    return fail(err);
  }
}

export async function lockTermGrades(termId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const before = await prisma.term.findUniqueOrThrow({ where: { id: termId } });
    await withAudit(
      { action: "term.grades.lock", entityType: "Term", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.term.update({ where: { id: termId }, data: { gradesLocked: true } });
        return { entityId: termId, value: { id: termId } };
      },
    );
    return { ok: true, data: { id: termId } };
  } catch (err) {
    return fail(err);
  }
}

export async function unlockTermGrades(termId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const before = await prisma.term.findUniqueOrThrow({ where: { id: termId } });
    await withAudit(
      { action: "term.grades.unlock", entityType: "Term", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.term.update({ where: { id: termId }, data: { gradesLocked: false } });
        return { entityId: termId, value: { id: termId } };
      },
    );
    return { ok: true, data: { id: termId } };
  } catch (err) {
    return fail(err);
  }
}

export async function exportRoster(sectionId: string): Promise<ActionResult<{ filename: string; csv: string }>> {
  try {
    await assertSectionOwnership(sectionId);
    const section = await prisma.section.findUniqueOrThrow({ where: { id: sectionId }, include: { subject: true } });
    const rows = await prisma.enrollment.findMany({
      where: { sectionId, softDeleted: false },
      orderBy: { student: { lastName: "asc" } },
      include: { student: { select: { studentId: true, firstName: true, lastName: true, program: true, yearLevel: true } } },
    });
    const esc = (v: unknown) => {
      const s = String(v ?? "");
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      "studentId,lastName,firstName,program,yearLevel,status,grade",
      ...rows.map((r) =>
        [r.student.studentId, r.student.lastName, r.student.firstName, r.student.program, r.student.yearLevel, r.status, r.grade ?? ""].map(esc).join(","),
      ),
    ];
    return { ok: true, data: { filename: `roster-${section.subject.code}-${section.sectionCode}.csv`, csv: lines.join("\n") } };
  } catch (err) {
    return fail(err);
  }
}
