"use server";

import { z } from "zod";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { assertNoHold } from "@/lib/holds/checks";
import { computeDegreeAudit } from "@/lib/degree-audit/fetch";
import { computeHonors } from "@/lib/graduation/honors";
import { notify, notifyStudent } from "@/lib/notifications/send";
import type { ClearanceDepartment, Role } from "@/generated/prisma/client";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  return toActionError(err);
}

function invalidateGraduation(studentId?: string) {
  revalidateTag("degree-audit", "max");
  revalidateTag("graduation-summary", "max");
  revalidateTag("dashboard-stats", "max");
  revalidateTag("obe-attainment", "max");
  if (studentId) revalidateTag(`degree-audit-student-${studentId}`, "max");
}

const CLEARANCE_DEPARTMENTS: ClearanceDepartment[] = [
  "LIBRARY", "FINANCE", "REGISTRAR", "DEAN", "STUDENT_AFFAIRS",
  "ATHLETICS", "MEDICAL", "DORMITORY", "PROPERTY_CUSTODIAN", "ADVISER",
];

/** Department → roles allowed to sign off (Admin always allowed; dedicated roles added Phase 7). */
const DEPARTMENT_ROLES: Record<ClearanceDepartment, Role[]> = {
  LIBRARY: ["LIBRARY", "LIBRARIAN", "ADMIN", "REGISTRAR"],
  FINANCE: ["FINANCE", "ADMIN", "REGISTRAR"],
  DEAN: ["DEAN", "ADMIN", "REGISTRAR"],
  REGISTRAR: ["REGISTRAR", "ADMIN"],
  STUDENT_AFFAIRS: ["STUDENT_AFFAIRS_COORDINATOR", "ADMIN", "REGISTRAR"],
  ATHLETICS: ["ATHLETICS_COORDINATOR", "ADMIN", "REGISTRAR"],
  MEDICAL: ["HEALTH_OFFICER", "ADMIN", "REGISTRAR"],
  DORMITORY: ["DORM_MANAGER", "ADMIN", "REGISTRAR"],
  PROPERTY_CUSTODIAN: ["ADMIN", "REGISTRAR"],
  ADVISER: ["ADMIN", "REGISTRAR"],
};

async function requireClearanceRole(department: ClearanceDepartment) {
  const actor = await requireUser();
  if (!DEPARTMENT_ROLES[department].includes(actor.role)) {
    throw new ForbiddenError(`This clearance department requires one of: ${DEPARTMENT_ROLES[department].join(", ")}.`);
  }
  return actor;
}

export async function submitGraduationApplication(
  termId: string,
  curriculumId?: string,
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    let studentId: string;
    if (actor.role === "STUDENT") {
      const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
      if (!me?.linkedStudentId) throw new ForbiddenError("No linked student record.");
      studentId = me.linkedStudentId;
    } else {
      throw new ForbiddenError("Students submit their own graduation applications.");
    }
    await assertNoHold(studentId, "graduation");

    // Phase 13: graduate students use the distinct thesis-track path (spec §4/§10).
    // Undergraduate degree audit is NOT the gate for graduate students.
    const gradStudent = await prisma.graduateStudent.findUnique({ where: { studentId }, select: { id: true } }).catch(() => null);
    if (gradStudent) {
      const { validateGraduateGraduation } = await import("@/lib/grad/actions");
      const check = await validateGraduateGraduation(studentId);
      if (!check.ok) {
        return {
          ok: false,
          error: {
            code: "GRADUATION_BLOCKED_THESIS",
            status: 409,
            message: `Graduate graduation blocked: ${check.errors.join(" ")}`,
          },
        };
      }
      const term = await prisma.term.findUniqueOrThrow({ where: { id: termId } });
      const curriculumRow = await prisma.curriculum.findFirst({
        where: { program: (await prisma.student.findUniqueOrThrow({ where: { id: studentId }, select: { program: true } })).program, isActive: true },
        select: { id: true },
      }).catch(() => null);
      const result = await withAudit(
        { action: "graduation.apply", entityType: "GraduationApplication", roles: ["STUDENT"] },
        async (tx) => {
          const row = await tx.graduationApplication.create({
            data: {
              studentId,
              curriculumId: curriculumRow?.id ?? curriculumId ?? "",
              termId,
              academicYear: term.academicYear,
              status: "CLEARANCE_PENDING",
              clearanceItems: { create: CLEARANCE_DEPARTMENTS.map((department) => ({ department })) },
            },
            select: { id: true },
          });
          return { entityId: row.id, value: row };
        },
      );
      return { ok: true, data: result };
    }

    const audit = await computeDegreeAudit(studentId, curriculumId);
    if (audit.status !== "READY_FOR_GRADUATION") {
      return {
        ok: false,
        error: {
          code: "NOT_READY",
          status: 409,
          message: `Degree audit status is ${audit.status} — all requirements, residency, GWA and holds must be clear before applying.`,
        },
      };
    }
    const term = await prisma.term.findUniqueOrThrow({ where: { id: termId } });
    const existing = await prisma.graduationApplication.findFirst({
      where: { studentId, termId, status: { notIn: ["WITHDRAWN", "REJECTED"] } },
    });
    if (existing) throw new Error("An active graduation application already exists for this term.");

    const result = await withAudit(
      { action: "graduation.apply", entityType: "GraduationApplication", roles: ["STUDENT"] },
      async (tx) => {
        const row = await tx.graduationApplication.create({
          data: {
            studentId,
            curriculumId: audit.curriculumId,
            termId,
            academicYear: term.academicYear,
            status: "CLEARANCE_PENDING",
            clearanceItems: { create: CLEARANCE_DEPARTMENTS.map((department) => ({ department })) },
          },
          select: { id: true },
        });
        return { entityId: row.id, value: { id: row.id } };
      },
    );
    invalidateGraduation(studentId);
    await notifyStudent(studentId, {
      type: "graduation.applied",
      title: "Graduation application received",
      body: "Your application is now in clearance review.",
      linkUrl: "/my-degree",
      email: true,
    }).catch(() => undefined);
    const registrars = await prisma.user.findMany({ where: { role: { in: ["ADMIN", "REGISTRAR"] } }, select: { id: true } });
    for (const r of registrars) {
      await notify({
        recipientId: r.id,
        type: "graduation.applied",
        title: "New graduation application",
        body: `Application ${result.id} entered clearance.`,
        linkUrl: `/admin/graduations/${result.id}`,
      }).catch(() => undefined);
    }
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function signOffClearanceItem(
  applicationId: string,
  department: ClearanceDepartment,
  remarks?: string,
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireClearanceRole(department);
    const before = await prisma.clearanceItem.findUniqueOrThrow({
      where: { applicationId_department: { applicationId, department } },
    });
    // Phase 12: domain checks gate LIBRARY/MEDICAL/DORMITORY/ATHLETICS sign-off.
    if (["LIBRARY", "MEDICAL", "DORMITORY", "ATHLETICS"].includes(department)) {
      const appRow = await prisma.graduationApplication.findUniqueOrThrow({
        where: { id: applicationId },
        select: { studentId: true },
      });
      const { computeDomainClearance } = await import("@/lib/campus/clearance");
      const checks = await computeDomainClearance(appRow.studentId);
      const mine = checks.find((c) => c.department === department);
      if (mine && !mine.cleared) {
        return {
          ok: false,
          error: {
            code: "DOMAIN_BLOCKED",
            status: 409,
            message: `${department} clearance blocked: ${mine.reasons.join("; ") || "domain check failed"}.`,
          },
        };
      }
    }
    const result = await withAudit(
      {
        action: "graduation.clearance.signoff",
        entityType: "ClearanceItem",
        roles: [...DEPARTMENT_ROLES[department]],
        loadBefore: async () => before,
      },
      async (tx, actor) => {
        await tx.clearanceItem.update({
          where: { id: before.id },
          data: { status: "CLEARED", signedOffById: actor.id, signedOffAt: new Date(), remarks: remarks ?? null },
        });
        const remaining = await tx.clearanceItem.count({
          where: { applicationId, status: { not: "CLEARED" } },
        });
        if (remaining === 0) {
          await tx.graduationApplication.update({
            where: { id: applicationId },
            data: { status: "CLEARANCE_COMPLETE" },
          });
        }
        return { entityId: before.id, value: { id: before.id } };
      },
    );
    const app = await prisma.graduationApplication.findUnique({ where: { id: applicationId }, select: { studentId: true, status: true } });
    if (app) {
      await notifyStudent(app.studentId, {
        type: "graduation.clearance.updated",
        title: "Clearance update",
        body: `${department} clearance signed off. Application status: ${app.status}.`,
        linkUrl: "/my-degree",
      }).catch(() => undefined);
    }
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function blockClearanceItem(
  applicationId: string,
  department: ClearanceDepartment,
  remarks: string,
): Promise<ActionResult<{ id: string }>> {
  try {
    const parsedRemarks = z.string().trim().min(1, "Blocking remarks are required.").parse(remarks);
    await requireClearanceRole(department);
    const before = await prisma.clearanceItem.findUniqueOrThrow({
      where: { applicationId_department: { applicationId, department } },
    });
    const result = await withAudit(
      {
        action: "graduation.clearance.block",
        entityType: "ClearanceItem",
        roles: [...DEPARTMENT_ROLES[department]],
        loadBefore: async () => before,
      },
      async (tx, actor) => {
        await tx.clearanceItem.update({
          where: { id: before.id },
          data: { status: "BLOCKED", signedOffById: actor.id, signedOffAt: new Date(), remarks: parsedRemarks },
        });
        return { entityId: before.id, value: { id: before.id } };
      },
    );
    const app = await prisma.graduationApplication.findUnique({ where: { id: applicationId }, select: { studentId: true } });
    if (app) {
      await notifyStudent(app.studentId, {
        type: "graduation.clearance.updated",
        title: "Clearance blocked",
        body: `${department} clearance blocked: ${parsedRemarks}`,
        linkUrl: "/my-degree",
      }).catch(() => undefined);
    }
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

const endorseSchema = z.object({
  honors: z.string().optional(),
  degreeTitle: z.string().trim().min(1).optional(),
});

export async function endorseByCommittee(
  applicationId: string,
  input?: unknown,
): Promise<ActionResult<{ id: string; honors: string | null }>> {
  try {
    await requireRole("REGISTRAR");
    const parsed = endorseSchema.parse(input ?? {});
    const app = await prisma.graduationApplication.findUniqueOrThrow({ where: { id: applicationId } });
    if (app.status !== "CLEARANCE_COMPLETE") {
      return { ok: false, error: { code: "INVALID_TRANSITION", status: 409, message: `Cannot endorse from status ${app.status} (requires CLEARANCE_COMPLETE).` } };
    }
    const audit = await computeDegreeAudit(app.studentId, app.curriculumId);
    const grades = await prisma.enrollment.findMany({
      where: { studentId: app.studentId, status: "COMPLETED", gradeApproved: true },
      select: { grade: true },
    });
    const honors = parsed.honors ?? computeHonors(audit.gwa, grades.map((g) => g.grade));
    const student = await prisma.student.findUniqueOrThrow({ where: { id: app.studentId }, select: { program: true } });
    const degreeTitle = parsed.degreeTitle ?? `Bachelor of Science in ${student.program.replace(/^BS\s+/i, "")}`;
    await withAudit(
      { action: "graduation.committee.endorse", entityType: "GraduationApplication", roles: ["REGISTRAR"], loadBefore: async () => app },
      async (tx, actor) => {
        await tx.graduationApplication.update({
          where: { id: applicationId },
          data: { status: "COMMITTEE_ENDORSED", committeeEndorsedAt: new Date(), committeeEndorsedBy: actor.id, honors, degreeTitle },
        });
        return { entityId: applicationId, value: { id: applicationId, honors } };
      },
    );
    await notifyStudent(app.studentId, {
      type: "graduation.endorsed",
      title: "Graduation endorsed",
      body: `The committee endorsed your graduation${honors ? ` with ${honors}` : ""}. Awaiting Registrar approval.`,
      linkUrl: "/my-degree",
      email: true,
    }).catch(() => undefined);
    return { ok: true, data: { id: applicationId, honors } };
  } catch (err) {
    return fail(err);
  }
}

export async function approveByRegistrar(applicationId: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("REGISTRAR");
    const app = await prisma.graduationApplication.findUniqueOrThrow({ where: { id: applicationId } });
    if (app.status !== "COMMITTEE_ENDORSED") {
      return { ok: false, error: { code: "INVALID_TRANSITION", status: 409, message: `Requires COMMITTEE_ENDORSED (current: ${app.status}).` } };
    }
    await withAudit(
      { action: "graduation.registrar.approve", entityType: "GraduationApplication", roles: ["REGISTRAR"], loadBefore: async () => app },
      async (tx, actor) => {
        await tx.graduationApplication.update({
          where: { id: applicationId },
          data: { status: "REGISTRAR_APPROVED", registrarApprovedAt: new Date(), registrarApprovedBy: actor.id },
        });
        return { entityId: applicationId, value: { id: applicationId } };
      },
    );
    await notifyStudent(app.studentId, {
      type: "graduation.approved",
      title: "Graduation approved by Registrar",
      body: "Awaiting Board approval.",
      linkUrl: "/my-degree",
      email: true,
    }).catch(() => undefined);
    return { ok: true, data: { id: applicationId } };
  } catch (err) {
    return fail(err);
  }
}

export async function approveByBoard(applicationId: string, resolutionNumber: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN");
    const resolution = z.string().trim().min(1, "A Board resolution number is required.").parse(resolutionNumber);
    const app = await prisma.graduationApplication.findUniqueOrThrow({ where: { id: applicationId } });
    if (app.status !== "REGISTRAR_APPROVED") {
      return { ok: false, error: { code: "INVALID_TRANSITION", status: 409, message: `Requires REGISTRAR_APPROVED (current: ${app.status}).` } };
    }
    await withAudit(
      { action: "graduation.board.approve", entityType: "GraduationApplication", roles: ["ADMIN"], loadBefore: async () => app },
      async (tx, actor) => {
        await tx.graduationApplication.update({
          where: { id: applicationId },
          data: { status: "BOARD_APPROVED", boardApprovedAt: new Date(), boardApprovedBy: actor.id, resolutionNumber: resolution },
        });
        return { entityId: applicationId, value: { id: applicationId } };
      },
    );
    await notifyStudent(app.studentId, {
      type: "graduation.approved",
      title: "Board approved your graduation",
      body: `Board resolution ${resolution}. Diploma conferment is next.`,
      linkUrl: "/my-degree",
      email: true,
    }).catch(() => undefined);
    return { ok: true, data: { id: applicationId } };
  } catch (err) {
    return fail(err);
  }
}

/**
 * Graduate (Admin). Linear, irreversible transition — there is intentionally
 * NO "undo graduate" action. Diploma auto-generation is deferred to the
 * registrar's one-click issuance (compositing is client-side; see PHASE6 doc):
 * the application links to the issue flow and `diplomaDocumentId` is set by
 * completeRequest/issueDocument follow-up, not fabricated here.
 */
export async function graduate(applicationId: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN");
    const app = await prisma.graduationApplication.findUniqueOrThrow({ where: { id: applicationId } });
    if (app.status !== "BOARD_APPROVED") {
      return { ok: false, error: { code: "INVALID_TRANSITION", status: 409, message: `Requires BOARD_APPROVED (current: ${app.status}).` } };
    }
    const student = await prisma.student.findUniqueOrThrow({ where: { id: app.studentId } });
    await withAudit(
      { action: "graduation.graduate", entityType: "GraduationApplication", roles: ["ADMIN"], loadBefore: async () => app },
      async (tx) => {
        await tx.graduationApplication.update({
          where: { id: applicationId },
          data: { status: "GRADUATED", graduatedAt: new Date() },
        });
        await tx.student.update({ where: { id: app.studentId }, data: { status: "GRADUATED" } });
        await tx.alumniRecord.upsert({
          where: { studentId: app.studentId },
          update: {},
          create: {
            studentId: app.studentId,
            graduatedAt: new Date(),
            degreeTitle: app.degreeTitle ?? student.program,
            honors: app.honors ?? null,
            curriculumId: app.curriculumId,
            currentEmail: student.email,
            currentPhone: student.phone ?? null,
            currentAddress: student.address ?? null,
            consentToContact: false,
          },
        });
        return { entityId: applicationId, value: { id: applicationId } };
      },
    );
    invalidateGraduation(app.studentId);
    await notifyStudent(app.studentId, {
      type: "graduation.graduated",
      title: "Congratulations — you graduated",
      body: `Degree conferred: ${app.degreeTitle ?? student.program}${app.honors ? ` (${app.honors})` : ""}. Your diploma can be requested from My Documents.`,
      linkUrl: "/my-alumni",
      email: true,
    }).catch(() => undefined);
    return { ok: true, data: { id: applicationId } };
  } catch (err) {
    return fail(err);
  }
}

export async function withdrawApplication(applicationId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsedReason = z.string().trim().min(1, "A withdrawal reason is required.").parse(reason);
    const actor = await requireUser();
    const app = await prisma.graduationApplication.findUniqueOrThrow({ where: { id: applicationId } });
    if (actor.role === "STUDENT") {
      const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
      if (!me?.linkedStudentId || me.linkedStudentId !== app.studentId) throw new ForbiddenError("Students may withdraw only their own application.");
    } else if (actor.role !== "ADMIN") {
      throw new ForbiddenError("Only the student or an Admin may withdraw.");
    }
    if (app.status === "GRADUATED") throw new Error("Graduated applications cannot be withdrawn.");
    await withAudit(
      { action: "graduation.withdraw", entityType: "GraduationApplication", roles: ["ADMIN", "STUDENT"], loadBefore: async () => app },
      async (tx) => {
        await tx.graduationApplication.update({
          where: { id: applicationId },
          data: { status: "WITHDRAWN", withdrewAt: new Date(), withdrawalReason: parsedReason },
        });
        return { entityId: applicationId, value: { id: applicationId } };
      },
    );
    invalidateGraduation(app.studentId);
    return { ok: true, data: { id: applicationId } };
  } catch (err) {
    return fail(err);
  }
}

export async function rejectApplication(applicationId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN");
    const parsedReason = z.string().trim().min(1, "A rejection reason is required.").parse(reason);
    const app = await prisma.graduationApplication.findUniqueOrThrow({ where: { id: applicationId } });
    if (app.status === "GRADUATED" || app.status === "WITHDRAWN") {
      return { ok: false, error: { code: "INVALID_TRANSITION", status: 409, message: `Cannot reject a ${app.status} application.` } };
    }
    await withAudit(
      { action: "graduation.reject", entityType: "GraduationApplication", roles: ["ADMIN"], loadBefore: async () => app },
      async (tx) => {
        await tx.graduationApplication.update({
          where: { id: applicationId },
          data: { status: "REJECTED", reviewedAt: new Date(), reviewNote: parsedReason },
        });
        return { entityId: applicationId, value: { id: applicationId } };
      },
    );
    await notifyStudent(app.studentId, {
      type: "graduation.withdrawn",
      title: "Graduation application update",
      body: `Your application was rejected: ${parsedReason}`,
      linkUrl: "/my-degree",
    }).catch(() => undefined);
    invalidateGraduation(app.studentId);
    return { ok: true, data: { id: applicationId } };
  } catch (err) {
    return fail(err);
  }
}

/** Transfer-out withdrawal: sets INACTIVE + destination, audited as student.transfer. */
export async function withdrawStudentForTransfer(
  studentId: string,
  destinationInstitution: string,
): Promise<ActionResult<{ id: string }>> {
  try {
    const destination = z.string().trim().min(1).parse(destinationInstitution);
    const before = await prisma.student.findUniqueOrThrow({ where: { id: studentId } });
    await assertNoHold(studentId, "documents");
    await withAudit(
      { action: "student.transfer", entityType: "Student", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.student.update({
          where: { id: studentId },
          data: { status: "INACTIVE", transferDestination: destination, withdrawnAt: new Date() },
        });
        return { entityId: studentId, value: { id: studentId } };
      },
    );
    return { ok: true, data: { id: studentId } };
  } catch (err) {
    return fail(err);
  }
}
