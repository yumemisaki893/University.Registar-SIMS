"use server";

import { z } from "zod";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import {
  companySupervisorCreateSchema, dailyLogSchema, evaluationSchema, hostCompanyCreateSchema,
  ojtPlacementProposeSchema, ojtProgramCreateSchema, siteVisitSchema,
} from "@/lib/phase13/schemas";
import { dec } from "@/lib/finance/money";
import { storeFile } from "@/lib/admissions/storage";
import { notifyStudent } from "@/lib/notifications/send";
import { revalidateTag } from "next/cache";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  if (err && typeof err === "object" && "code" in err && "status" in err) {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  return toActionError(err);
}

function coded(code: string, status: number, message: string): Error {
  const e = new Error(message);
  Object.assign(e, { code, status });
  return e;
}

const OJT = ["ADMIN", "OJT_COORDINATOR"] as const;

export async function createOjtProgram(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = ojtProgramCreateSchema.parse(input);
    const row = await withAudit(
      { action: "ojt.program.create", entityType: "OjtProgram", roles: [...OJT] },
      async (tx, actor) => {
        const created = await tx.ojtProgram.create({
          data: { ...data, allowedYearLevelsJson: data.allowedYearLevelsJson as never, createdById: actor.id },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function createHostCompany(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = hostCompanyCreateSchema.parse(input);
    const row = await withAudit(
      { action: "ojt.company.create", entityType: "HostCompany", roles: [...OJT] },
      async (tx) => {
        const created = await tx.hostCompany.create({
          data: {
            name: data.name, industry: data.industry, address: data.address, city: data.city,
            province: data.province, region: data.region,
            contactPersonName: data.contactPersonName, contactEmail: data.contactEmail,
            contactPhone: data.contactPhone ?? null, website: data.website ?? null,
            description: data.description ?? null,
            moaBlobUrl: data.moaBlobUrl ?? null, moaSignedAt: data.moaSignedAt ?? null,
            moaExpiresAt: data.moaExpiresAt ?? null,
            moaContactSignatory: data.moaContactSignatory ?? null,
            moaInstitutionSignatory: data.moaInstitutionSignatory ?? null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function verifyHostCompany(companyId: string, input: { moaBlobUrl: string; moaSignedAt: string; moaExpiresAt?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({
      moaBlobUrl: z.string().min(1, "MOA document required for verification."),
      moaSignedAt: z.coerce.date(), moaExpiresAt: z.coerce.date().optional(),
    }).parse(input);
    const row = await withAudit(
      { action: "ojt.company.verify", entityType: "HostCompany", roles: [...OJT] },
      async (tx, actor) => {
        const updated = await tx.hostCompany.update({
          where: { id: companyId },
          data: {
            isVerified: true, verifiedAt: new Date(), verifiedById: actor.id,
            moaBlobUrl: parsed.moaBlobUrl, moaSignedAt: parsed.moaSignedAt,
            moaExpiresAt: parsed.moaExpiresAt ?? null,
          },
          select: { id: true },
        });
        return { entityId: companyId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function createCompanySupervisor(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = companySupervisorCreateSchema.parse(input);
    const row = await withAudit(
      { action: "ojt.supervisor.create", entityType: "CompanySupervisor", roles: [...OJT] },
      async (tx) => {
        const created = await tx.companySupervisor.create({
          data: {
            companyId: data.companyId, userId: data.userId ?? null,
            firstName: data.firstName, lastName: data.lastName, position: data.position,
            email: data.email, phone: data.phone ?? null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

async function assertStudentEligibleForOjt(studentId: string, program: { minUnitsCompleted: number; minGwa: number | null; program: string; allowedYearLevelsJson: unknown }) {
  const student = await prisma.student.findUniqueOrThrow({
    where: { id: studentId },
    select: { program: true, yearLevel: true, status: true },
  });
  const reasons: string[] = [];
  if (student.program !== program.program) reasons.push(`Program mismatch (student: ${student.program}, OJT program: ${program.program})`);
  const allowedYears = (program.allowedYearLevelsJson as number[] | null) ?? [];
  if (allowedYears.length && !allowedYears.includes(student.yearLevel)) reasons.push(`Year level ${student.yearLevel} not allowed (allowed: ${allowedYears.join(", ")})`);
  const enrollments = await prisma.enrollment.findMany({
    where: { studentId, softDeleted: false, status: "COMPLETED", gradeApproved: true },
    include: { section: { include: { subject: true } } },
  }).catch(() => []);
  const units = enrollments.reduce((s, e) => s + e.section.subject.units, 0);
  if (units < program.minUnitsCompleted) reasons.push(`Completed units ${units} < required ${program.minUnitsCompleted}`);
  if (program.minGwa !== null) {
    const audit = await prisma.degreeAudit.findFirst({ where: { studentId }, orderBy: { computedAt: "desc" }, select: { gwa: true } }).catch(() => null);
    if (audit && audit.gwa > program.minGwa) reasons.push(`GWA ${audit.gwa} does not meet minimum ${program.minGwa} (inverted scale)`);
  }
  const suspension = await prisma.disciplinarySanction.count({
    where: { status: "ACTIVE", sanctionType: "SUSPENSION", case: { incident: { studentId } } },
  }).catch(() => 0);
  if (suspension > 0) reasons.push("Active suspension sanction");
  return reasons;
}

export async function proposePlacement(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("ADMIN", "OJT_COORDINATOR");
    const data = ojtPlacementProposeSchema.parse(input);
    const program = await prisma.ojtProgram.findUniqueOrThrow({ where: { id: data.ojtProgramId } });
    const reasons = await assertStudentEligibleForOjt(data.studentId, program);
    if (reasons.length) {
      return { ok: false, error: { code: "ELIGIBILITY_FAILED", status: 422, message: `Student not eligible: ${reasons.join("; ")}` } };
    }
    const row = await withAudit(
      { action: "ojt.placement.propose", entityType: "OjtPlacement", roles: [...OJT] },
      async (tx) => {
        const created = await tx.ojtPlacement.create({
          data: {
            ojtProgramId: data.ojtProgramId, studentId: data.studentId, companyId: data.companyId,
            supervisorId: data.supervisorId ?? null, facultyAdviserId: data.facultyAdviserId ?? null,
            expectedHours: data.expectedHours, workMode: data.workMode, proposedById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function approvePlacement(
  placementId: string,
  input: { startDate: string; endDate: string; weeklyScheduleJson?: unknown; workMode?: string },
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("ADMIN", "OJT_COORDINATOR");
    const parsed = z.object({
      startDate: z.coerce.date(), endDate: z.coerce.date(),
      weeklyScheduleJson: z.unknown().optional(),
      workMode: z.enum(["ONSITE", "HYBRID", "REMOTE"]).optional(),
    }).parse(input);
    const placement = await prisma.ojtPlacement.findUniqueOrThrow({
      where: { id: placementId },
      include: { company: true },
    });
    if (!placement.company.isVerified) {
      return { ok: false, error: { code: "COMPANY_NOT_VERIFIED", status: 422, message: "Host company MOA is not verified." } };
    }
    if (placement.company.moaExpiresAt && placement.company.moaExpiresAt < parsed.startDate) {
      return { ok: false, error: { code: "MOA_EXPIRED", status: 422, message: "Company MOA expired before placement start." } };
    }
    const blockingHold = await prisma.hold.findFirst({
      where: { studentId: placement.studentId, releasedAt: null, severity: "BLOCKING" },
      select: { id: true },
    }).catch(() => null);
    if (blockingHold) {
      return { ok: false, error: { code: "HELD", status: 409, message: "Student has a blocking hold." } };
    }
    const suspension = await prisma.disciplinarySanction.count({
      where: { status: "ACTIVE", sanctionType: "SUSPENSION", case: { incident: { studentId: placement.studentId } } },
    }).catch(() => 0);
    if (suspension > 0) {
      return { ok: false, error: { code: "CONDUCT_SUSPENSION", status: 409, message: "Student has an active suspension sanction." } };
    }
    const row = await withAudit(
      { action: "ojt.placement.approve", entityType: "OjtPlacement", roles: [...OJT] },
      async (tx) => {
        const updated = await tx.ojtPlacement.update({
          where: { id: placementId },
          data: {
            status: "APPROVED", approvedAt: new Date(), approvedById: actor.id,
            startDate: parsed.startDate, endDate: parsed.endDate,
            weeklyScheduleJson: (parsed.weeklyScheduleJson ?? null) as never,
            ...(parsed.workMode ? { workMode: parsed.workMode } : {}),
          },
          select: { id: true },
        });
        return { entityId: placementId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function activatePlacement(placementId: string, input: { safetyOrientationAt?: string; ndaSignedAt?: string; insuranceEnrolledAt?: string; contractBlobUrl?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    if (!["ADMIN", "OJT_COORDINATOR"].includes(actor.role)) throw coded("FORBIDDEN", 403, "Only coordinators may activate placements.");
    const placement = await prisma.ojtPlacement.findUniqueOrThrow({ where: { id: placementId } });
    const merged = {
      safetyOrientationAt: input.safetyOrientationAt ? new Date(input.safetyOrientationAt) : placement.safetyOrientationAt,
      ndaSignedAt: input.ndaSignedAt ? new Date(input.ndaSignedAt) : placement.ndaSignedAt,
      insuranceEnrolledAt: input.insuranceEnrolledAt ? new Date(input.insuranceEnrolledAt) : placement.insuranceEnrolledAt,
    };
    if (!merged.safetyOrientationAt) {
      return { ok: false, error: { code: "ORIENTATION_REQUIRED", status: 422, message: "Safety orientation must be recorded before activation." } };
    }
    if (!merged.ndaSignedAt) {
      return { ok: false, error: { code: "NDA_REQUIRED", status: 422, message: "NDA signature must be recorded before activation." } };
    }
    if (!merged.insuranceEnrolledAt) {
      return { ok: false, error: { code: "INSURANCE_REQUIRED", status: 422, message: "Insurance enrollment must be recorded before activation." } };
    }
    const row = await withAudit(
      { action: "ojt.placement.activate", entityType: "OjtPlacement", roles: ["ADMIN", "OJT_COORDINATOR"] },
      async (tx) => {
        const updated = await tx.ojtPlacement.update({
          where: { id: placementId },
          data: { status: "ACTIVE", ...merged, contractBlobUrl: input.contractBlobUrl ?? placement.contractBlobUrl },
          select: { id: true },
        });
        return { entityId: placementId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function submitDailyLog(placementId: string, input: unknown): Promise<ActionResult<{ id: string; hoursWorked: number }>> {
  try {
    const actor = await requireUser();
    if (actor.role !== "STUDENT") throw coded("FORBIDDEN", 403, "Only the student may submit daily logs.");
    const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
    const placement = await prisma.ojtPlacement.findUniqueOrThrow({ where: { id: placementId } });
    if (!me?.linkedStudentId || me.linkedStudentId !== placement.studentId) {
      throw coded("FORBIDDEN", 403, "Daily logs may only be submitted for your own placement.");
    }
    if (placement.status !== "ACTIVE") {
      return { ok: false, error: { code: "PLACEMENT_NOT_ACTIVE", status: 409, message: `Placement is ${placement.status}; logs require ACTIVE.` } };
    }
    const data = dailyLogSchema.parse(input);
    let hours = data.hoursWorked;
    if (hours === undefined && data.timeIn && data.timeOut) {
      hours = Math.round(((data.timeOut.getTime() - data.timeIn.getTime()) / 3600000) * 100) / 100;
    }
    if (hours === undefined) {
      return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: "hoursWorked (or timeIn/timeOut) is required." } };
    }
    if (hours > 12) {
      return { ok: false, error: { code: "HOURS_LIMIT_EXCEEDED", status: 422, message: "Daily hours may not exceed 12." } };
    }
    const row = await withAudit(
      { action: "ojt.daily.log.submit", entityType: "OjtDailyLog", roles: ["STUDENT"] },
      async (tx) => {
        const created = await tx.ojtDailyLog.create({
          data: {
            placementId, logDate: data.logDate,
            timeIn: data.timeIn ?? null, timeOut: data.timeOut ?? null,
            hoursWorked: dec(hours!) as never,
            tasksAccomplished: data.tasksAccomplished,
            skillsAppliedJson: (data.skillsAppliedJson ?? null) as never,
            challenges: data.challenges ?? null,
            attachmentsJson: (data.attachmentsJson ?? null) as never,
            studentSignedAt: new Date(),
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: { id: row.id, hoursWorked: hours } };
  } catch (err) { return fail(err); }
}

export async function reviewDailyLog(logId: string, input: { status: string; reviewNote?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const parsed = z.object({
      status: z.enum(["SUPERVISOR_REVIEWED", "FACULTY_REVIEWED", "REJECTED"]),
      reviewNote: z.string().optional(),
    }).parse(input);
    const log = await prisma.ojtDailyLog.findUniqueOrThrow({
      where: { id: logId },
      include: { placement: { select: { supervisorId: true, facultyAdviserId: true } } },
    });
    const supervisor = log.placement.supervisorId
      ? await prisma.companySupervisor.findUnique({ where: { id: log.placement.supervisorId }, select: { userId: true } }).catch(() => null)
      : null;
    const faculty = log.placement.facultyAdviserId
      ? await prisma.faculty.findUnique({ where: { id: log.placement.facultyAdviserId }, select: { userId: true } }).catch(() => null)
      : null;
    const isSupervisor = supervisor?.userId === actor.id;
    const isFaculty = faculty?.userId === actor.id;
    const isOjtStaff = ["ADMIN", "OJT_COORDINATOR"].includes(actor.role);
    if (parsed.status === "SUPERVISOR_REVIEWED" && !isSupervisor && !isOjtStaff) {
      throw coded("FORBIDDEN", 403, "Only the company supervisor may supervisor-review logs.");
    }
    if (parsed.status === "FACULTY_REVIEWED" && !isFaculty && !isOjtStaff) {
      throw coded("FORBIDDEN", 403, "Only the faculty adviser may faculty-review logs.");
    }
    if (parsed.status === "REJECTED" && !isSupervisor && !isFaculty && !isOjtStaff) {
      throw coded("FORBIDDEN", 403, "Only the supervisor or faculty adviser may reject logs.");
    }
    if (parsed.status === "FACULTY_REVIEWED" && log.status !== "SUPERVISOR_REVIEWED" && !isOjtStaff) {
      return { ok: false, error: { code: "SUPERVISOR_REVIEW_FIRST", status: 409, message: "Supervisor review must come before faculty review." } };
    }
    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.ojtDailyLog.update({
        where: { id: logId },
        data: {
          status: parsed.status, reviewedById: actor.id, reviewedAt: new Date(),
          reviewNote: parsed.reviewNote ?? null,
          ...(parsed.status === "SUPERVISOR_REVIEWED" ? { supervisorSignedAt: new Date() } : {}),
        },
        select: { id: true },
      });
      if (parsed.status === "FACULTY_REVIEWED") {
        const hours = Number(log.hoursWorked.toFixed(2));
        await tx.ojtPlacement.update({
          where: { id: log.placementId },
          data: { completedHours: { increment: Math.round(hours) } },
        });
      }
      await writeAudit({
        actorId: actor.id, action: "ojt.daily.log.review", entityType: "OjtDailyLog", entityId: logId, tx,
        after: { status: parsed.status },
      });
      return updated;
    });
    return { ok: true, data: result };
  } catch (err) { return fail(err); }
}

function weightedRating(criteria: { weight: number; rating: number }[]): number {
  const total = criteria.reduce((s, c) => s + c.weight, 0);
  if (!total) return 0;
  return Math.round((criteria.reduce((s, c) => s + c.weight * c.rating, 0) / total) * 100) / 100;
}

export async function submitEvaluation(placementId: string, input: unknown): Promise<ActionResult<{ id: string; overallRating: number }>> {
  try {
    const actor = await requireUser();
    const data = evaluationSchema.parse(input);
    const placement = await prisma.ojtPlacement.findUniqueOrThrow({ where: { id: placementId } });
    // Resolve evaluator identity authorization.
    let evaluatorId: string | null = null;
    if (data.evaluatorType === "COMPANY_SUPERVISOR") {
      const sup = placement.supervisorId
        ? await prisma.companySupervisor.findUnique({ where: { id: placement.supervisorId }, select: { userId: true } }).catch(() => null)
        : null;
      if (sup?.userId !== actor.id && !["ADMIN", "OJT_COORDINATOR"].includes(actor.role)) {
        throw coded("FORBIDDEN", 403, "Only the company supervisor may submit supervisor evaluations.");
      }
      evaluatorId = placement.supervisorId;
    } else if (data.evaluatorType === "FACULTY_ADVISER") {
      const fac = placement.facultyAdviserId
        ? await prisma.faculty.findUnique({ where: { id: placement.facultyAdviserId }, select: { userId: true } }).catch(() => null)
        : null;
      if (fac?.userId !== actor.id && !["ADMIN", "OJT_COORDINATOR"].includes(actor.role)) {
        throw coded("FORBIDDEN", 403, "Only the faculty adviser may submit faculty evaluations.");
      }
      evaluatorId = placement.facultyAdviserId;
    } else {
      const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } }).catch(() => null);
      if (me?.linkedStudentId !== placement.studentId) {
        throw coded("FORBIDDEN", 403, "Self-evaluation is only for the placement student.");
      }
      evaluatorId = placement.studentId;
    }
    const existing = await prisma.ojtEvaluation.findFirst({
      where: { placementId, evaluatorType: data.evaluatorType, period: data.period },
      select: { id: true },
    });
    if (existing) {
      return { ok: false, error: { code: "ALREADY_SUBMITTED", status: 409, message: "An evaluation for this evaluator/period already exists." } };
    }
    const overallRating = weightedRating(data.criteriaJson);
    const row = await withAudit(
      { action: "ojt.evaluation.submit", entityType: "OjtEvaluation", roles: ["ADMIN", "OJT_COORDINATOR", "FACULTY", "STUDENT"] },
      async (tx) => {
        const created = await tx.ojtEvaluation.create({
          data: {
            placementId, evaluatorType: data.evaluatorType, evaluatorId,
            evaluatorRole: actor.role, period: data.period,
            criteriaJson: data.criteriaJson as never, overallRating,
            strengths: data.strengths ?? null, areasForImprovement: data.areasForImprovement ?? null,
            recommendation: data.recommendation ?? null, signedAt: new Date(),
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: { id: row.id, overallRating } };
  } catch (err) { return fail(err); }
}

export async function finalizeFinalEvaluation(placementId: string): Promise<ActionResult<{ composite: number }>> {
  try {
    await requireRole("ADMIN", "OJT_COORDINATOR");
    const finals = await prisma.ojtEvaluation.findMany({
      where: { placementId, period: "FINAL" },
      select: { evaluatorType: true, overallRating: true },
    });
    const types = new Set(finals.map((f) => f.evaluatorType));
    if (types.has("COMPANY_SUPERVISOR") === false || types.has("FACULTY_ADVISER") === false || types.has("STUDENT_SELF") === false) {
      return { ok: false, error: { code: "EVALUATIONS_INCOMPLETE", status: 422, message: "All three final evaluations are required." } };
    }
    const composite = Math.round(finals.reduce((s, f) => s + f.overallRating, 0) / finals.length * 100) / 100;
    const actor = await requireUser();
    await writeAudit({
      actorId: actor.id, action: "ojt.evaluation.finalize", entityType: "OjtPlacement", entityId: placementId,
      after: { composite, breakdown: finals },
    }).catch(() => undefined);
    return { ok: true, data: { composite } };
  } catch (err) { return fail(err); }
}

export async function scheduleSiteVisit(placementId: string, input: { visitDate: string; visitType?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    if (!["ADMIN", "OJT_COORDINATOR", "FACULTY"].includes(actor.role)) throw coded("FORBIDDEN", 403, "Forbidden.");
    const parsed = z.object({
      visitDate: z.coerce.date(),
      visitType: z.enum(["REGULAR", "SPOT_CHECK", "FINAL_EVALUATION", "PROBLEM_RESOLUTION"]).default("REGULAR"),
    }).parse(input);
    const faculty = await prisma.faculty.findFirst({ where: { userId: actor.id }, select: { id: true } }).catch(() => null);
    const row = await withAudit(
      { action: "ojt.visit.schedule", entityType: "OjtSiteVisit", roles: ["ADMIN", "OJT_COORDINATOR", "FACULTY"] },
      async (tx) => {
        const created = await tx.ojtSiteVisit.create({
          data: {
            placementId, visitDate: parsed.visitDate, visitType: parsed.visitType,
            facultyVisitorId: faculty?.id ?? actor.id, observations: "(scheduled — pending visit)",
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordSiteVisit(placementId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const data = siteVisitSchema.parse(input);
    const faculty = await prisma.faculty.findFirst({ where: { userId: actor.id }, select: { id: true } }).catch(() => null);
    if (!faculty && !["ADMIN", "OJT_COORDINATOR"].includes(actor.role)) {
      throw coded("FORBIDDEN", 403, "Only faculty advisers record site visits.");
    }
    const row = await withAudit(
      { action: "ojt.visit.record", entityType: "OjtSiteVisit", roles: ["ADMIN", "OJT_COORDINATOR", "FACULTY"] },
      async (tx) => {
        const created = await tx.ojtSiteVisit.create({
          data: {
            placementId, visitDate: data.visitDate, visitType: data.visitType,
            facultyVisitorId: faculty?.id ?? actor.id,
            attendeesJson: (data.attendeesJson ?? null) as never,
            observations: data.observations,
            supervisorMeetingNotes: data.supervisorMeetingNotes ?? null,
            studentMeetingNotes: data.studentMeetingNotes ?? null,
            concerns: data.concerns ?? null, actionsRequired: data.actionsRequired ?? null,
            photoBlobUrlsJson: (data.photoBlobUrlsJson ?? null) as never,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function completePlacement(placementId: string, input: { finalGrade: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    if (!["ADMIN", "OJT_COORDINATOR", "FACULTY"].includes(actor.role)) throw coded("FORBIDDEN", 403, "Forbidden.");
    const parsed = z.object({ finalGrade: z.string().trim().min(1) }).parse(input);
    const placement = await prisma.ojtPlacement.findUniqueOrThrow({
      where: { id: placementId },
      include: { ojtProgram: { select: { requiredHours: true, courseCode: true } } },
    });
    if (placement.completedHours < placement.expectedHours) {
      return { ok: false, error: { code: "HOURS_INCOMPLETE", status: 422, message: `Completed ${placement.completedHours} of ${placement.expectedHours} expected hours.` } };
    }
    if (placement.completedHours < placement.ojtProgram.requiredHours) {
      return { ok: false, error: { code: "HOURS_INCOMPLETE", status: 422, message: `Completed ${placement.completedHours} of ${placement.ojtProgram.requiredHours} required CHED hours.` } };
    }
    const finals = await prisma.ojtEvaluation.findMany({
      where: { placementId, period: "FINAL" },
      select: { evaluatorType: true },
    });
    const types = new Set(finals.map((f) => f.evaluatorType));
    if (!types.has("COMPANY_SUPERVISOR") || !types.has("FACULTY_ADVISER")) {
      return { ok: false, error: { code: "EVALUATIONS_INCOMPLETE", status: 422, message: "Supervisor and faculty final evaluations are required." } };
    }
    const suspension = await prisma.disciplinarySanction.count({
      where: { status: "ACTIVE", sanctionType: "SUSPENSION", case: { incident: { studentId: placement.studentId } } },
    }).catch(() => 0);
    if (suspension > 0) {
      return { ok: false, error: { code: "CONDUCT_SUSPENSION", status: 409, message: "Active suspension blocks OJT completion." } };
    }
    const row = await withAudit(
      { action: "ojt.placement.complete", entityType: "OjtPlacement", roles: ["ADMIN", "OJT_COORDINATOR", "FACULTY"] },
      async (tx) => {
        const updated = await tx.ojtPlacement.update({
          where: { id: placementId },
          data: { status: "COMPLETED", finalGrade: parsed.finalGrade, gradeRecordedAt: new Date(), gradeRecordedById: actor.id },
          select: { id: true },
        });
        // Write Enrollment.grade via Phase 6 records if enrolled in the OJT subject
        // (spec: through the grade flow — we set the grade field; approval remains
        // the registrar's Phase 6 gate. Flagged in PHASE13 doc.)
        const enrollment = await tx.enrollment.findFirst({
          where: {
            studentId: placement.studentId, softDeleted: false,
            section: { subject: { code: placement.ojtProgram.courseCode } },
          },
          select: { id: true },
        }).catch(() => null);
        if (enrollment) {
          await tx.enrollment.update({
            where: { id: enrollment.id },
            data: { grade: parsed.finalGrade, status: "COMPLETED" },
          });
        }
        return { entityId: placementId, value: updated };
      },
    );
    await notifyStudent(placement.studentId, {
      type: "ojt.completed", title: "OJT completed",
      body: `Your OJT placement was completed with grade ${parsed.finalGrade}.`,
      linkUrl: "/my-ojt",
    }).catch(() => undefined);
    void row;
    revalidateTag("ojt-compliance", "max");
    return { ok: true, data: { id: placementId } };
  } catch (err) { return fail(err); }
}

export async function terminatePlacement(placementId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { reason: r } = z.object({ reason: z.string().trim().min(1) }).parse({ reason });
    const row = await withAudit(
      { action: "ojt.placement.terminate", entityType: "OjtPlacement", roles: [...OJT] },
      async (tx) => {
        const updated = await tx.ojtPlacement.update({
          where: { id: placementId },
          data: { status: "TERMINATED", terminatedAt: new Date(), terminationReason: r },
          select: { id: true },
        });
        return { entityId: placementId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function withdrawPlacement(placementId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const { reason: r } = z.object({ reason: z.string().trim().min(1) }).parse({ reason });
    const placement = await prisma.ojtPlacement.findUniqueOrThrow({ where: { id: placementId } });
    const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } }).catch(() => null);
    if (me?.linkedStudentId !== placement.studentId) throw coded("FORBIDDEN", 403, "Only the placement student may withdraw.");
    if (!["PROPOSED", "APPROVED"].includes(placement.status)) {
      return { ok: false, error: { code: "WITHDRAW_NOT_ALLOWED", status: 409, message: `Cannot withdraw from ${placement.status}.` } };
    }
    const row = await withAudit(
      { action: "ojt.placement.withdraw", entityType: "OjtPlacement", roles: ["STUDENT"] },
      async (tx) => {
        const updated = await tx.ojtPlacement.update({
          where: { id: placementId },
          data: { status: "WITHDRAWN", terminationReason: r },
          select: { id: true },
        });
        return { entityId: placementId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function generateOjtCertificate(placementId: string): Promise<ActionResult<{ pdfBlobUrl: string }>> {
  try {
    const actor = await requireRole("ADMIN", "OJT_COORDINATOR");
    const placement = await prisma.ojtPlacement.findUniqueOrThrow({
      where: { id: placementId },
      include: { student: { select: { firstName: true, lastName: true, studentId: true } }, company: { select: { name: true } }, ojtProgram: { select: { name: true, requiredHours: true } } },
    });
    if (placement.status !== "COMPLETED") {
      return { ok: false, error: { code: "NOT_COMPLETED", status: 409, message: "Certificate requires a COMPLETED placement." } };
    }
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const page = doc.addPage([595, 842]);
    let y = 780;
    const line = (text: string, size = 12, f = font) => { page.drawText(text, { x: 50, y, size, font: f, color: rgb(0.1, 0.1, 0.1) }); y -= size + 8; };
    line(process.env.INSTITUTION_NAME ?? "University Registrar", 16, bold);
    y -= 16;
    line("CERTIFICATE OF OJT COMPLETION", 15, bold);
    line(`Awarded to ${placement.student.lastName}, ${placement.student.firstName} (${placement.student.studentId})`);
    line(`Program: ${placement.ojtProgram.name} · Host: ${placement.company.name}`);
    line(`Hours completed: ${placement.completedHours} (required ${placement.ojtProgram.requiredHours})`);
    if (placement.finalGrade) line(`Final grade: ${placement.finalGrade}`, 12, bold);
    line(`Issued: ${new Date().toISOString().slice(0, 10)}`);
    const bytes = await doc.save();
    const pdfBlobUrl = await storeFile(`ojt/${placementId}/certificate.pdf`, bytes, "application/pdf");
    await writeAudit({
      actorId: actor.id, action: "ojt.certificate.generate", entityType: "OjtPlacement", entityId: placementId,
      after: { pdfBlobUrl },
    }).catch(() => undefined);
    return { ok: true, data: { pdfBlobUrl } };
  } catch (err) { return fail(err); }
}

export async function getPendingLogsForFaculty(placementId?: string): Promise<Record<string, unknown>[]> {
  const actor = await requireUser();
  const faculty = await prisma.faculty.findFirst({ where: { userId: actor.id }, select: { id: true } }).catch(() => null);
  const rows = await prisma.ojtDailyLog.findMany({
    where: {
      status: "SUPERVISOR_REVIEWED",
      ...(placementId ? { placementId } : {}),
      ...(faculty && actor.role === "FACULTY" ? { placement: { facultyAdviserId: faculty.id } } : {}),
    },
    orderBy: { logDate: "desc" },
    take: 100,
    include: { placement: { select: { studentId: true, student: { select: { studentId: true } } } } },
  }).catch(() => []);
  return JSON.parse(JSON.stringify(rows)) as Record<string, unknown>[];
}
