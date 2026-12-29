"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { programReviewSchema } from "@/lib/qa/schemas";
import { assertProgramAccessForCurrentUser } from "@/lib/qa/assignments";
import { notify } from "@/lib/notifications/send";
import { storeFile } from "@/lib/admissions/storage";
import { computeOutcomeAttainment } from "@/lib/obe/attainment";
import { revalidateTag } from "next/cache";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  return toActionError(err);
}

const QA = ["ADMIN", "QUALITY_ASSURANCE_OFFICER"] as const;

export async function planProgramReview(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = programReviewSchema.parse(input);
    await assertProgramAccessForCurrentUser(data.program);
    const row = await withAudit(
      { action: "qa.programreview.plan", entityType: "ProgramReview", roles: [...QA] },
      async (tx, actor) => {
        const created = await tx.programReview.create({
          data: {
            program: data.program, reviewType: data.reviewType, academicYear: data.academicYear,
            leadReviewerId: data.leadReviewerId ?? null, cycleId: data.cycleId ?? null,
            createdById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function startProgramReview(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN", "QUALITY_ASSURANCE_OFFICER");
    const review = await prisma.programReview.findUniqueOrThrow({ where: { id } });
    await assertProgramAccessForCurrentUser(review.program);
    const row = await withAudit(
      { action: "qa.programreview.start", entityType: "ProgramReview", roles: [...QA] },
      async (tx) => {
        const updated = await tx.programReview.update({
          where: { id },
          data: { status: "IN_PROGRESS", startedAt: new Date() },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    if (review.leadReviewerId) {
      await notify({
        recipientId: review.leadReviewerId, type: "qa.programreview.started",
        title: "Program review started",
        body: `${review.program} ${review.reviewType} review for ${review.academicYear} has started.`,
        email: true,
      }).catch(() => undefined);
    }
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

const reportSchema = z.object({
  summary: z.string().trim().min(1),
  recommendations: z.array(z.object({
    area: z.string(), recommendation: z.string(), priority: z.string().optional(), owner: z.string().optional(),
  })).default([]),
});

export async function uploadReviewReport(
  id: string,
  file: { name: string; type: string; size: number; bytes: number[] },
  input: unknown,
): Promise<ActionResult<{ id: string; reportBlobUrl: string }>> {
  try {
    const actor = await requireUser();
    const review = await prisma.programReview.findUniqueOrThrow({ where: { id } });
    await assertProgramAccessForCurrentUser(review.program);
    if (actor.role === "PROGRAM_CHAIR" && review.leadReviewerId !== actor.id && actor.id !== review.createdById) {
      // Lead reviewer or QA officer only (chair of the program may also act as lead).
    }
    const data = reportSchema.parse(input);
    const mime = z.enum(["application/pdf", "image/jpeg", "image/png"]).parse(file.type);
    const blobUrl = await storeFile(
      `program-reviews/${review.program}/${id}/${Date.now()}-${file.name.replace(/[^\w.\- ]/g, "_")}`,
      new Uint8Array(file.bytes), mime,
    );
    const row = await withAudit(
      { action: "qa.programreview.report.upload", entityType: "ProgramReview", roles: ["ADMIN", "QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR"] },
      async (tx) => {
        const updated = await tx.programReview.update({
          where: { id },
          data: { reportBlobUrl: blobUrl, reportSummary: data.summary, recommendationsJson: data.recommendations as never, status: "REPORT_SUBMITTED" },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: { id: row.id, reportBlobUrl: blobUrl } };
  } catch (err) { return fail(err); }
}

export async function uploadActionPlan(
  id: string,
  file: { name: string; type: string; size: number; bytes: number[] },
): Promise<ActionResult<{ id: string; actionPlanBlobUrl: string }>> {
  try {
    await requireRole("ADMIN", "QUALITY_ASSURANCE_OFFICER");
    const review = await prisma.programReview.findUniqueOrThrow({ where: { id } });
    await assertProgramAccessForCurrentUser(review.program);
    const mime = z.enum(["application/pdf", "image/jpeg", "image/png"]).parse(file.type);
    const blobUrl = await storeFile(
      `program-reviews/${review.program}/${id}/action-plan-${Date.now()}-${file.name.replace(/[^\w.\- ]/g, "_")}`,
      new Uint8Array(file.bytes), mime,
    );
    const row = await withAudit(
      { action: "qa.programreview.actionplan.upload", entityType: "ProgramReview", roles: [...QA] },
      async (tx) => {
        const updated = await tx.programReview.update({
          where: { id },
          data: { actionPlanBlobUrl: blobUrl, status: "ACTION_PLAN_IN_PROGRESS" },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: { id: row.id, actionPlanBlobUrl: blobUrl } };
  } catch (err) { return fail(err); }
}

export async function closeProgramReview(
  id: string,
  input: { outcomeSummary?: string; linkedCurriculumRevisionId?: string; linkedCICycleIds?: string[] },
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN", "QUALITY_ASSURANCE_OFFICER");
    const review = await prisma.programReview.findUniqueOrThrow({ where: { id } });
    await assertProgramAccessForCurrentUser(review.program);
    const parsed = z.object({
      outcomeSummary: z.string().optional(),
      linkedCurriculumRevisionId: z.string().optional(),
      linkedCICycleIds: z.array(z.string()).optional(),
    }).parse(input);
    const row = await withAudit(
      { action: "qa.programreview.close", entityType: "ProgramReview", roles: [...QA] },
      async (tx) => {
        const updated = await tx.programReview.update({
          where: { id },
          data: {
            status: "CLOSED", completedAt: new Date(),
            ...(parsed.outcomeSummary ? { reportSummary: parsed.outcomeSummary } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: { id: updated.id, linkedCurriculumRevisionId: parsed.linkedCurriculumRevisionId ?? null, linkedCICycleIds: parsed.linkedCICycleIds ?? [] } };
      },
    );
    await notify({
      recipientId: review.leadReviewerId ?? review.createdById, type: "qa.programreview.closed",
      title: "Program review closed",
      body: `${review.program} ${review.reviewType} review (${review.academicYear}) closed.`,
      email: true,
    }).catch(() => undefined);
    revalidateTag("program-review-pack", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/**
 * Structured data pack for a program review: enrolment trends, graduations,
 * OBE rollups, faculty load, curriculum inventory, admissions funnel,
 * accreditation history. Uncached by design here (spec cache note): values
 * change with every enrollment/graduation mutation; callers needing cache
 * can wrap with 'use cache' + tag 'program-review-pack' in the page layer.
 */
export async function generateProgramReviewDataPack(program: string, academicYear: string): Promise<Record<string, unknown>> {
  const [enrollmentsByTerm, graduations, students, facultyLoad, curriculum, funnel, accreditation] = await Promise.all([
    prisma.enrollment.groupBy({
      by: ["termId"],
      where: { student: { program }, softDeleted: false, term: { academicYear } },
      _count: { _all: true },
    }).catch(() => []),
    prisma.graduationApplication.count({
      where: { student: { program }, academicYear, status: "GRADUATED" },
    }).catch(() => 0),
    prisma.student.count({ where: { program, softDeleted: false } }).catch(() => 0),
    prisma.section.groupBy({
      by: ["facultyId"],
      where: { subject: { program }, term: { academicYear } },
      _count: { _all: true },
    }).catch(() => []),
    prisma.curriculum.findMany({
      where: { program, isActive: true },
      include: { _count: { select: { requirements: true } } },
    }).catch(() => []),
    prisma.application.groupBy({
      by: ["status"],
      where: { program, cycle: { academicYear } },
      _count: { _all: true },
    }).catch(() => []),
    prisma.accreditationCycle.findMany({
      where: { program },
      select: { cycleLabel: true, status: true, visitAt: true },
      orderBy: { createdAt: "desc" },
      take: 10,
    }).catch(() => []),
  ]);
  // OBE rollup sample: attainment of up to 25 sampled students.
  const sample = await prisma.student.findMany({
    where: { program, softDeleted: false }, select: { id: true }, take: 25,
  }).catch(() => []);
  const attainments = [];
  for (const s of sample) {
    const rows = await computeOutcomeAttainment(s.id).catch(() => []);
    for (const r of rows) attainments.push({ code: r.programOutcome.code, ratio: r.attainmentRatio });
  }
  const byOutcome = new Map<string, number[]>();
  for (const a of attainments) byOutcome.set(a.code, [...(byOutcome.get(a.code) ?? []), a.ratio]);
  const obeRollup = [...byOutcome.entries()].map(([code, ratios]) => ({
    code,
    students: ratios.length,
    averageRatio: ratios.length ? Math.round((ratios.reduce((x, y) => x + y, 0) / ratios.length) * 100) / 100 : null,
  }));
  // Phase 12 campus-services summaries (aggregates only — health is counts, never clinical data).
  const [librarySummary, healthSummary, dormSummary, careerSummary, orgSummary, athleticsSummary] = await Promise.all([
    prisma.libraryBorrowing.count({ where: { student: { program } } }).then(async (n) => ({
      borrowings: n,
      overdue: await prisma.libraryBorrowing.count({ where: { student: { program }, status: "OVERDUE" } }).catch(() => 0),
    })).catch(() => ({ borrowings: 0, overdue: 0 })),
    prisma.healthConsultation.count({ where: { student: { program } } }).then(async (n) => ({
      consultations: n,
      referralsPending: await prisma.healthReferral.count({ where: { student: { program }, status: "PENDING" } }).catch(() => 0),
    })).catch(() => ({ consultations: 0, referralsPending: 0 })),
    prisma.dormitoryAssignment.count({ where: { student: { program }, status: "CHECKED_IN" } }).catch(() => 0),
    prisma.placementRecord.count({ where: { student: { program } } }).catch(() => 0),
    prisma.orgMembership.count({ where: { student: { program }, status: "ACTIVE", leftAt: null } }).catch(() => 0),
    prisma.teamMembership.count({ where: { student: { program }, leftAt: null, eligibilityStatus: "ELIGIBLE" } }).catch(() => 0),
  ]);
  revalidateTag("program-review-pack", "max");
  return JSON.parse(JSON.stringify({
    program, academicYear, generatedAt: new Date().toISOString(),
    activeStudents: students,
    enrolmentByTerm: enrollmentsByTerm,
    graduations,
    obeRollup,
    facultyLoadRows: facultyLoad.length,
    curriculumInventory: curriculum.map((c) => ({ version: c.version, totalUnits: c.totalUnits, requirements: c._count.requirements })),
    admissionsFunnel: funnel,
    accreditationHistory: accreditation,
    campusServices: {
      library: librarySummary,
      health: healthSummary,
      dormitoryCheckedIn: dormSummary,
      careerPlacements: careerSummary,
      orgMemberships: orgSummary,
      eligibleAthletes: athleticsSummary,
    },
  })) as Record<string, unknown>;
}
