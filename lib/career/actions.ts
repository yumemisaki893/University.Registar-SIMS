"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { careerEventCreateSchema, employerCreateSchema, jobApplicationSchema, jobPostingCreateSchema, placementCreateSchema } from "@/lib/campus/schemas";
import { dec } from "@/lib/finance/money";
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

const CAREER = ["ADMIN", "CAREER_COUNSELOR"] as const;

export async function createEmployer(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = employerCreateSchema.parse(input);
    const row = await withAudit(
      { action: "career.employer.create", entityType: "Employer", roles: [...CAREER] },
      async (tx) => {
        const created = await tx.employer.create({ data, select: { id: true } });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function verifyEmployer(employerId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "career.employer.verify", entityType: "Employer", roles: [...CAREER] },
      async (tx, actor) => {
        const updated = await tx.employer.update({
          where: { id: employerId },
          data: { isVerified: true, verifiedAt: new Date(), verifiedById: actor.id },
          select: { id: true },
        });
        return { entityId: employerId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function createJobPosting(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const allowed = ["ADMIN", "CAREER_COUNSELOR"].includes(actor.role);
    if (!allowed) throw coded("FORBIDDEN", 403, "Only career counselors or Admin may post jobs.");
    const data = jobPostingCreateSchema.parse(input);
    const employer = await prisma.employer.findUniqueOrThrow({ where: { id: data.employerId } });
    if (data.status === "ACTIVE" && !employer.isVerified) {
      throw coded("POSTING_REQUIRES_VERIFIED_EMPLOYER", 422, "Employer must be verified before a posting goes ACTIVE.");
    }
    const row = await withAudit(
      { action: "career.posting.create", entityType: "JobPosting", roles: [...CAREER] },
      async (tx) => {
        const created = await tx.jobPosting.create({
          data: {
            employerId: data.employerId, title: data.title, description: data.description,
            requirements: data.requirements ?? null, location: data.location ?? null,
            employmentType: data.employmentType,
            salaryRangeMin: data.salaryRangeMin !== undefined ? (dec(data.salaryRangeMin) as never) : null,
            salaryRangeMax: data.salaryRangeMax !== undefined ? (dec(data.salaryRangeMax) as never) : null,
            targetProgramsJson: (data.targetProgramsJson ?? null) as never,
            targetYearLevelsJson: (data.targetYearLevelsJson ?? null) as never,
            closesAt: data.closesAt ?? null, postedById: actor.id, status: data.status,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function closeJobPosting(jobPostingId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "career.posting.close", entityType: "JobPosting", roles: [...CAREER] },
      async (tx) => {
        const updated = await tx.jobPosting.update({ where: { id: jobPostingId }, data: { status: "CLOSED" }, select: { id: true } });
        return { entityId: jobPostingId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function applyToJob(jobPostingId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    if (actor.role !== "STUDENT") throw coded("FORBIDDEN", 403, "Only students may apply.");
    const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
    if (!me?.linkedStudentId) throw coded("NO_STUDENT_RECORD", 422, "No linked student record.");
    const studentRecordId = me.linkedStudentId;
    const data = jobApplicationSchema.parse(input);
    const posting = await prisma.jobPosting.findUniqueOrThrow({
      where: { id: jobPostingId },
      include: { employer: true },
    });
    if (posting.status !== "ACTIVE") throw coded("POSTING_CLOSED", 409, "This posting is not active.");
    const student = await prisma.student.findUniqueOrThrow({ where: { id: me.linkedStudentId }, select: { program: true, yearLevel: true } });
    const targetPrograms = (posting.targetProgramsJson as string[] | null) ?? [];
    if (targetPrograms.length && !targetPrograms.includes(student.program)) {
      throw coded("PROGRAM_NOT_ELIGIBLE", 422, `This posting targets: ${targetPrograms.join(", ")}.`);
    }
    const targetYears = (posting.targetYearLevelsJson as number[] | null) ?? [];
    if (targetYears.length && !targetYears.includes(student.yearLevel)) {
      throw coded("YEAR_NOT_ELIGIBLE", 422, `This posting targets year levels: ${targetYears.join(", ")}.`);
    }
    const existing = await prisma.jobApplication.findUnique({
      where: { jobPostingId_studentId: { jobPostingId, studentId: me.linkedStudentId } },
    });
    if (existing) throw coded("ALREADY_APPLIED", 409, "You have already applied to this posting.");
    const row = await withAudit(
      { action: "career.apply", entityType: "JobApplication", roles: ["STUDENT"] },
      async (tx) => {
        const created = await tx.jobApplication.create({
          data: {
            jobPostingId, studentId: studentRecordId,
            resumeBlobUrl: data.resumeBlobUrl, coverLetter: data.coverLetter ?? null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function reviewApplication(
  applicationId: string,
  input: { status: string; feedback?: string },
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("ADMIN", "CAREER_COUNSELOR");
    const parsed = z.object({
      status: z.enum(["UNDER_REVIEW", "SHORTLISTED", "INTERVIEWED", "OFFERED", "HIRED", "REJECTED"]),
      feedback: z.string().optional(),
    }).parse(input);
    const row = await withAudit(
      { action: "career.application.review", entityType: "JobApplication", roles: [...CAREER] },
      async (tx) => {
        const updated = await tx.jobApplication.update({
          where: { id: applicationId },
          data: { status: parsed.status, feedback: parsed.feedback ?? null, reviewedAt: new Date(), reviewedById: actor.id },
          select: { id: true, studentId: true },
        });
        return { entityId: applicationId, value: updated };
      },
    );
    const app = await prisma.jobApplication.findUnique({ where: { id: applicationId }, select: { studentId: true } });
    if (app) {
      await notifyStudent(app.studentId, {
        type: "career.application.status", title: "Application update",
        body: `Your job application status is now ${parsed.status.replace(/_/g, " ")}.`,
        linkUrl: "/my-career",
      }).catch(() => undefined);
    }
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function createCareerEvent(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("ADMIN", "CAREER_COUNSELOR");
    const data = careerEventCreateSchema.parse(input);
    const row = await withAudit(
      { action: "career.event.create", entityType: "CareerEvent", roles: [...CAREER] },
      async (tx) => {
        const created = await tx.careerEvent.create({
          data: {
            title: data.title, description: data.description ?? null, eventType: data.eventType,
            eventDate: data.eventDate, endDate: data.endDate ?? null, venue: data.venue ?? null,
            isOnline: data.isOnline, meetingUrl: data.meetingUrl ?? null,
            targetProgramsJson: (data.targetProgramsJson ?? null) as never,
            capacity: data.capacity ?? null, organizerId: actor.id,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function registerForCareerEvent(eventId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    if (actor.role !== "STUDENT") throw coded("FORBIDDEN", 403, "Only students may register.");
    const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
    if (!me?.linkedStudentId) throw coded("NO_STUDENT_RECORD", 422, "No linked student record.");
    const studentRecordId = me.linkedStudentId;
    const event = await prisma.careerEvent.findUniqueOrThrow({ where: { id: eventId } });
    if (event.capacity !== null && event.registeredCount >= event.capacity) {
      throw coded("EVENT_FULL", 409, "Event capacity reached.");
    }
    const row = await withAudit(
      { action: "career.event.register", entityType: "CareerEventRegistration", roles: ["STUDENT"] },
      async (tx) => {
        const created = await tx.careerEventRegistration.create({
          data: { eventId, studentId: studentRecordId },
          select: { id: true },
        });
        await tx.careerEvent.update({ where: { id: eventId }, data: { registeredCount: { increment: 1 } } });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function markEventAttendance(eventId: string, studentIds: string[]): Promise<ActionResult<{ marked: number }>> {
  try {
    const actor = await requireRole("ADMIN", "CAREER_COUNSELOR");
    const ids = z.array(z.string()).parse(studentIds);
    const result = await prisma.careerEventRegistration.updateMany({
      where: { eventId, studentId: { in: ids } },
      data: { attended: true, attendedAt: new Date() },
    });
    await writeAudit({
      actorId: actor.id, action: "career.event.attendance", entityType: "CareerEvent", entityId: eventId,
      after: { marked: result.count },
    }).catch(() => undefined);
    return { ok: true, data: { marked: result.count } };
  } catch (err) { return fail(err); }
}

export async function recordPlacement(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("ADMIN", "CAREER_COUNSELOR");
    const data = placementCreateSchema.parse(input);
    const student = await prisma.student.findUniqueOrThrow({ where: { id: data.studentId }, select: { status: true } });
    const row = await withAudit(
      { action: "career.placement.record", entityType: "PlacementRecord", roles: [...CAREER] },
      async (tx) => {
        const created = await tx.placementRecord.create({
          data: {
            studentId: data.studentId, employerName: data.employerName, employerId: data.employerId ?? null,
            jobTitle: data.jobTitle, employmentType: data.employmentType, startDate: data.startDate,
            endDate: data.endDate ?? null,
            salaryRangeMin: data.salaryRangeMin !== undefined ? (dec(data.salaryRangeMin) as never) : null,
            salaryRangeMax: data.salaryRangeMax !== undefined ? (dec(data.salaryRangeMax) as never) : null,
            isRelatedToField: data.isRelatedToField, isFirstJob: data.isFirstJob,
            reportedById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    if (student.status === "GRADUATED") {
      await prisma.alumniRecord.updateMany({
        where: { studentId: data.studentId },
        data: { employer: data.employerName, jobTitle: data.jobTitle },
      }).catch(() => undefined);
      await writeAudit({
        actorId: actor.id, action: "career.alumni.sync", entityType: "PlacementRecord", entityId: row.id,
        after: { studentId: data.studentId, employer: data.employerName },
      }).catch(() => undefined);
    }
    revalidateTag("career-placement", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function verifyPlacement(placementId: string, note?: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "career.placement.verify", entityType: "PlacementRecord", roles: [...CAREER] },
      async (tx, actor) => {
        const updated = await tx.placementRecord.update({
          where: { id: placementId },
          data: { verifiedAt: new Date(), verifiedById: actor.id, verificationNote: note ?? null },
          select: { id: true },
        });
        return { entityId: placementId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}
