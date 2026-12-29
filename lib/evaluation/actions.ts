"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { stripIdentities, extractAnonymousComments } from "@/lib/evaluation/anonymity";
import { DEFAULT_INSTRUMENT_V1 } from "@/lib/evaluation/instruments/default-v1";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

class EvaluationLockedError extends Error {
  readonly code = "EVALUATION_LOCKED" as const;
  constructor(message = "Evaluation results are available only after the period closes.") {
    super(message);
    this.name = "EvaluationLockedError";
  }
}

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof EvaluationLockedError) {
    return { ok: false, error: { code: "EVALUATION_LOCKED", status: 409, message: err.message } };
  }
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  return toActionError(err);
}

export async function createEvaluationPeriod(input: {
  termId: string;
  opensAt: string;
  closesAt: string;
  instrumentJson?: unknown;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const data = z.object({
      termId: z.string().min(1),
      opensAt: z.coerce.date(),
      closesAt: z.coerce.date(),
      instrumentJson: z.unknown().optional(),
    }).refine((v) => v.closesAt > v.opensAt, { message: "closesAt must be after opensAt." }).parse(input);
    const result = await withAudit(
      { action: "evaluation.period.create", entityType: "FacultyEvaluationPeriod", roles: ["ADMIN"] },
      async (tx, actor) => {
        const row = await tx.facultyEvaluationPeriod.create({
          data: {
            termId: data.termId,
            opensAt: data.opensAt,
            closesAt: data.closesAt,
            instrumentJson: (data.instrumentJson ?? DEFAULT_INSTRUMENT_V1) as never,
            createdById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: row.id, value: { id: row.id } };
      },
    );
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

async function setPeriodActive(id: string, active: boolean, action: "evaluation.period.activate" | "evaluation.period.close") {
  const before = await prisma.facultyEvaluationPeriod.findUniqueOrThrow({ where: { id } });
  await withAudit(
    { action, entityType: "FacultyEvaluationPeriod", roles: ["ADMIN"], loadBefore: async () => before },
    async (tx) => {
      await tx.facultyEvaluationPeriod.update({ where: { id }, data: { isActive: active } });
      return { entityId: id, value: { id } };
    },
  );
  return { ok: true as const, data: { id } };
}

export async function activateEvaluationPeriod(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN");
    return await setPeriodActive(id, true, "evaluation.period.activate");
  } catch (err) {
    return fail(err);
  }
}

export async function closeEvaluationPeriod(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN");
    return await setPeriodActive(id, false, "evaluation.period.close");
  } catch (err) {
    return fail(err);
  }
}

export async function submitEvaluation(
  periodId: string,
  sectionId: string,
  responsesJson: Record<string, unknown>,
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    if (actor.role !== "STUDENT") throw new ForbiddenError("Only students may submit evaluations.");
    const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
    if (!me?.linkedStudentId) throw new ForbiddenError("No linked student record.");
    const studentId = me.linkedStudentId;

    const period = await prisma.facultyEvaluationPeriod.findUniqueOrThrow({ where: { id: periodId } });
    const now = new Date();
    if (!period.isActive || now < period.opensAt || now > period.closesAt) {
      throw new Error("This evaluation period is not open.");
    }
    const section = await prisma.section.findUniqueOrThrow({ where: { id: sectionId }, include: { faculty: true } });
    const enrolled = await prisma.enrollment.findFirst({
      where: { studentId, sectionId, softDeleted: false },
      select: { id: true },
    });
    if (!enrolled) throw new ForbiddenError("You are not enrolled in this section.");
    if (!section.facultyId) throw new Error("Section has no assigned faculty to evaluate.");

    const instrument = period.instrumentJson as { items?: { id: string; required: boolean }[] } | null;
    const items = instrument?.items ?? [];
    for (const item of items) {
      if (item.required && responsesJson[item.id] === undefined) {
        throw new Error(`Required item ${item.id} is unanswered.`);
      }
    }
    const numeric = Object.values(responsesJson)
      .map((v) => (typeof v === "object" && v !== null && "rating" in (v as Record<string, unknown>) ? Number((v as { rating: unknown }).rating) : Number(v)))
      .filter((n) => !Number.isNaN(n));
    const overallRating = numeric.length ? Number((numeric.reduce((s, n) => s + n, 0) / numeric.length).toFixed(2)) : 0;

    const result = await withAudit(
      { action: "evaluation.submit", entityType: "FacultyEvaluationResponse", roles: ["STUDENT"] },
      async (tx) => {
        const row = await tx.facultyEvaluationResponse.create({
          data: {
            periodId,
            sectionId,
            facultyId: section.facultyId!,
            studentId,
            responsesJson: responsesJson as never,
            overallRating,
            isAnonymous: true,
          },
          select: { id: true },
        });
        return { entityId: row.id, value: { id: row.id } };
      },
    );
    // Audit must never contain responses or identity — withAudit's after is the returned {id} only. ✓ by construction.
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function flagEvaluationResponse(responseId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN");
    const parsed = z.string().trim().min(1).parse(reason);
    const before = await prisma.facultyEvaluationResponse.findUniqueOrThrow({ where: { id: responseId } });
    await withAudit(
      { action: "evaluation.flag", entityType: "FacultyEvaluationResponse", roles: ["ADMIN"], loadBefore: async () => ({ flaggedForReview: before.flaggedForReview }) },
      async (tx) => {
        await tx.facultyEvaluationResponse.update({ where: { id: responseId }, data: { flaggedForReview: true } });
        return { entityId: responseId, value: { id: responseId, reason: parsed } };
      },
    );
    return { ok: true, data: { id: responseId } };
  } catch (err) {
    return fail(err);
  }
}

export interface FacultyEvaluationSummary {
  facultyId: string;
  periodId: string;
  responseCount: number;
  overallAverage: number;
  perItemAverages: Record<string, number>;
  comments: string[];
}

/** Anonymous summary: faculty (own, after close only), Admin/Dean anytime aggregate. Identity stripped via anonymity.ts. */
export async function getFacultyEvaluationSummary(facultyId: string, periodId: string): Promise<ActionResult<FacultyEvaluationSummary>> {
  try {
    const actor = await requireUser();
    const period = await prisma.facultyEvaluationPeriod.findUniqueOrThrow({ where: { id: periodId } });
    const isOwnFaculty = actor.role === "FACULTY" && (await prisma.faculty.findUnique({ where: { userId: actor.id }, select: { id: true } }))?.id === facultyId;
    const isPrivileged = actor.role === "ADMIN" || actor.role === "DEAN";
    if (!isOwnFaculty && !isPrivileged) throw new ForbiddenError("Forbidden.");
    const closed = !period.isActive || new Date() > period.closesAt;
    if (isOwnFaculty && !closed) throw new EvaluationLockedError();

    const rows = await prisma.facultyEvaluationResponse.findMany({ where: { facultyId, periodId } });
    const anonymous = stripIdentities(rows);
    const perItem = new Map<string, { sum: number; n: number }>();
    for (const r of anonymous) {
      const responses = (r.responsesJson ?? {}) as Record<string, unknown>;
      for (const [itemId, value] of Object.entries(responses)) {
        const n = typeof value === "object" && value !== null && "rating" in (value as Record<string, unknown>)
          ? Number((value as { rating: unknown }).rating)
          : Number(value);
        if (Number.isNaN(n)) continue;
        const cell = perItem.get(itemId) ?? { sum: 0, n: 0 };
        cell.sum += n;
        cell.n += 1;
        perItem.set(itemId, cell);
      }
    }
    const perItemAverages: Record<string, number> = {};
    for (const [k, v] of perItem) perItemAverages[k] = Number((v.sum / v.n).toFixed(2));
    return {
      ok: true,
      data: {
        facultyId,
        periodId,
        responseCount: rows.length,
        overallAverage: rows.length ? Number((rows.reduce((s, r) => s + r.overallRating, 0) / rows.length).toFixed(2)) : 0,
        perItemAverages,
        comments: extractAnonymousComments(rows),
      },
    };
  } catch (err) {
    return fail(err);
  }
}

/** Admin investigation flow ONLY: raw rows, mandatory reason, audited as evaluation.raw.view. Identity stays server-side. */
export async function getRawEvaluationResponses(
  periodId: string,
  reason: string,
): Promise<ActionResult<Record<string, unknown>[]>> {
  try {
    await requireRole("ADMIN");
    const parsed = z.string().trim().min(8, "An investigation reason (min 8 chars) is required.").parse(reason);
    const actor = await requireUser();
    await writeAudit({
      actorId: actor.id,
      action: "evaluation.raw.view",
      entityType: "FacultyEvaluationPeriod",
      entityId: periodId,
      after: { reason: parsed },
    });
    const rows = await prisma.facultyEvaluationResponse.findMany({ where: { periodId }, take: 500 });
    return { ok: true, data: JSON.parse(JSON.stringify(rows)) as Record<string, unknown>[] };
  } catch (err) {
    return fail(err);
  }
}

export async function getDepartmentEvaluationRollup(periodId: string): Promise<ActionResult<Record<string, unknown>[]>> {
  try {
    await requireRole("ADMIN", "DEAN");
    const rows = await prisma.facultyEvaluationResponse.findMany({ where: { periodId }, include: { faculty: { select: { id: true, firstName: true, lastName: true, department: true } } } });
    const byFaculty = new Map<string, { facultyId: string; name: string; department: string; ratings: number[]; comments: string[] }>();
    for (const r of rows) {
      const key = r.facultyId;
      const entry = byFaculty.get(key) ?? { facultyId: key, name: `${r.faculty.lastName}, ${r.faculty.firstName}`, department: r.faculty.department, ratings: [], comments: [] };
      entry.ratings.push(r.overallRating);
      entry.comments.push(...extractAnonymousComments([r]));
      byFaculty.set(key, entry);
    }
    return {
      ok: true,
      data: [...byFaculty.values()].map((e) => ({
        facultyId: e.facultyId,
        name: e.name,
        department: e.department,
        responseCount: e.ratings.length,
        average: e.ratings.length ? Number((e.ratings.reduce((s, n) => s + n, 0) / e.ratings.length).toFixed(2)) : 0,
        comments: e.comments.slice(0, 20),
      })),
    };
  } catch (err) {
    return fail(err);
  }
}
