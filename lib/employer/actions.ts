"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { applicationStatusUpdateSchema, employerAccountCreateSchema } from "@/lib/phase13/schemas";
import { dec } from "@/lib/finance/money";
import { notifyStudent } from "@/lib/notifications/send";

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

export async function registerEmployerAccount(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = employerAccountCreateSchema.parse(input);
    const row = await withAudit(
      { action: "employer.account.create", entityType: "EmployerAccount", roles: ["ADMIN", "ALUMNI_RELATIONS_OFFICER", "REGISTRAR"] },
      async (tx) => {
        const created = await tx.employerAccount.create({
          data: { employerId: data.employerId, userId: data.userId, role: data.role },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function verifyEmployerAccount(accountId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "employer.account.verify", entityType: "EmployerAccount", roles: ["ADMIN", "ALUMNI_RELATIONS_OFFICER"] },
      async (tx) => {
        const updated = await tx.employerAccount.update({
          where: { id: accountId },
          data: { isActive: true },
          select: { id: true },
        });
        return { entityId: accountId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

async function requireEmployerAccount() {
  const actor = await requireUser();
  if (actor.role === "ADMIN" || actor.role === "CAREER_COUNSELOR" || actor.role === "ALUMNI_RELATIONS_OFFICER") {
    return { actor, employerId: null as string | null };
  }
  if (actor.role !== "EMPLOYER_PARTNER") throw new ForbiddenError("Employer portal access requires an employer account.");
  const account = await prisma.employerAccount.findUnique({
    where: { userId: actor.id },
    include: { employer: { select: { isVerified: true } } },
  }).catch(() => null);
  if (!account || !account.isActive) throw new ForbiddenError("Employer account is inactive or missing.");
  return { actor, employerId: account.employerId, employerVerified: account.employer.isVerified };
}

const postingSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  requirements: z.string().optional(),
  location: z.string().optional(),
  employmentType: z.enum(["FULL_TIME", "PART_TIME", "INTERNSHIP", "CONTRACT", "PROJECT_BASED", "VOLUNTEER"]).default("FULL_TIME"),
  salaryRangeMin: z.coerce.number().nonnegative().optional(),
  salaryRangeMax: z.coerce.number().nonnegative().optional(),
  targetProgramsJson: z.array(z.string()).optional(),
  targetYearLevelsJson: z.array(z.coerce.number().int()).optional(),
  closesAt: z.coerce.date().optional(),
}).refine((j) => j.salaryRangeMin === undefined || j.salaryRangeMax === undefined || j.salaryRangeMin <= j.salaryRangeMax, { message: "salaryRangeMin must be <= salaryRangeMax." });

export async function createEmployerJobPosting(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const { actor, employerId, employerVerified } = await requireEmployerAccount();
    const data = postingSchema.parse(input);
    if (employerId && !employerVerified) {
      throw coded("EMPLOYER_NOT_VERIFIED", 422, "Employer must be verified before posting.");
    }
    const targetEmployerId = employerId ?? z.object({ employerId: z.string().min(1) }).parse(input).employerId;
    const employer = await prisma.employer.findUniqueOrThrow({ where: { id: targetEmployerId } });
    if (!employer.isVerified) {
      throw coded("POSTING_REQUIRES_VERIFIED_EMPLOYER", 422, "Employer must be verified (Phase 12 gate).");
    }
    const row = await withAudit(
      { action: "employer.posting.create", entityType: "JobPosting", roles: ["ADMIN", "ALUMNI_RELATIONS_OFFICER", "EMPLOYER_PARTNER", "CAREER_COUNSELOR"] },
      async (tx) => {
        const created = await tx.jobPosting.create({
          data: {
            employerId: targetEmployerId, title: data.title, description: data.description,
            requirements: data.requirements ?? null, location: data.location ?? null,
            employmentType: data.employmentType,
            salaryRangeMin: data.salaryRangeMin !== undefined ? (dec(data.salaryRangeMin) as never) : null,
            salaryRangeMax: data.salaryRangeMax !== undefined ? (dec(data.salaryRangeMax) as never) : null,
            targetProgramsJson: (data.targetProgramsJson ?? null) as never,
            targetYearLevelsJson: (data.targetYearLevelsJson ?? null) as never,
            closesAt: data.closesAt ?? null, postedById: actor.id, status: "ACTIVE",
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/**
 * Employer application view: masked student info until shortlisted.
 * Full profiles (grades/finances/disciplinary) are NEVER exposed (spec rule).
 * Audited on every non-summary view.
 */
export async function viewApplications(jobPostingId: string): Promise<ActionResult<Record<string, unknown>[]>> {
  try {
    const { actor, employerId } = await requireEmployerAccount();
    const posting = await prisma.jobPosting.findUniqueOrThrow({ where: { id: jobPostingId } });
    if (employerId && posting.employerId !== employerId) {
      throw new ForbiddenError("This posting belongs to another employer.");
    }
    const apps = await prisma.jobApplication.findMany({
      where: { jobPostingId },
      include: { student: { select: { firstName: true, lastName: true, program: true, yearLevel: true, email: true } } },
    });
    await writeAudit({
      actorId: actor.id, action: "employer.applications.view", entityType: "JobPosting", entityId: jobPostingId,
      after: { count: apps.length },
    }).catch(() => undefined);
    const masked = apps.map((a) => {
      const shortlisted = ["SHORTLISTED", "INTERVIEWED", "OFFERED", "HIRED"].includes(a.status);
      return {
        id: a.id, status: a.status, appliedAt: a.appliedAt,
        student: shortlisted
          ? { name: `${a.student.firstName} ${a.student.lastName}`, program: a.student.program, yearLevel: a.student.yearLevel, email: a.student.email }
          : { name: `${a.student.firstName.charAt(0)}. ${a.student.lastName}`, program: a.student.program, yearLevel: a.student.yearLevel, email: null },
        resumeBlobUrl: a.resumeBlobUrl,
        coverLetter: a.coverLetter,
      };
    });
    return { ok: true, data: masked as unknown as Record<string, unknown>[] };
  } catch (err) { return fail(err); }
}

export async function updateEmployerApplicationStatus(applicationId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const { actor, employerId } = await requireEmployerAccount();
    const parsed = applicationStatusUpdateSchema.parse(input);
    const app = await prisma.jobApplication.findUniqueOrThrow({
      where: { id: applicationId },
      include: { jobPosting: { select: { employerId: true } } },
    });
    if (employerId && app.jobPosting.employerId !== employerId) {
      throw new ForbiddenError("This application belongs to another employer's posting.");
    }
    const row = await withAudit(
      { action: "employer.application.status", entityType: "JobApplication", roles: ["ADMIN", "ALUMNI_RELATIONS_OFFICER", "EMPLOYER_PARTNER", "CAREER_COUNSELOR"] },
      async (tx) => {
        const updated = await tx.jobApplication.update({
          where: { id: applicationId },
          data: { status: parsed.status, feedback: parsed.feedback ?? null, reviewedAt: new Date(), reviewedById: actor.id },
          select: { id: true },
        });
        return { entityId: applicationId, value: updated };
      },
    );
    await notifyStudent(app.studentId, {
      type: "career.application.status", title: "Application update",
      body: `Your application status is now ${parsed.status.replace(/_/g, " ")}.`,
      linkUrl: "/my-career",
    }).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function viewOjtSupervisees(supervisorId: string): Promise<ActionResult<Record<string, unknown>[]>> {
  try {
    const { actor } = await requireEmployerAccount();
    void actor;
    const placements = await prisma.ojtPlacement.findMany({
      where: { supervisorId },
      include: {
        student: { select: { firstName: true, lastName: true, studentId: true } },
        ojtProgram: { select: { name: true } },
        dailyLogs: { where: { status: "SUBMITTED" }, orderBy: { logDate: "desc" }, take: 20 },
      },
      orderBy: { proposedAt: "desc" },
    });
    return { ok: true, data: JSON.parse(JSON.stringify(placements)) as Record<string, unknown>[] };
  } catch (err) { return fail(err); }
}
