"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { ciCycleSchema } from "@/lib/qa/schemas";
import { CI_PLAN_TEMPLATE } from "@/lib/ci/templates";
import { assertProgramAccessForCurrentUser } from "@/lib/qa/assignments";
import { notify } from "@/lib/notifications/send";
import { storeFile } from "@/lib/admissions/storage";
import { computeOutcomeAttainment } from "@/lib/obe/attainment";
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

async function assertOwnerOrQA(cycleId: string) {
  const actor = await requireUser();
  const cycle = await prisma.continuousImprovementCycle.findUniqueOrThrow({ where: { id: cycleId } });
  if (actor.role === "ADMIN" || actor.role === "QUALITY_ASSURANCE_OFFICER") return { actor, cycle };
  if (cycle.ownerId === actor.id) return { actor, cycle };
  await assertProgramAccessForCurrentUser(cycle.program);
  return { actor, cycle };
}

export async function createCICycle(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = ciCycleSchema.parse(input);
    await assertProgramAccessForCurrentUser(data.program);
    const row = await withAudit(
      { action: "ci.cycle.create", entityType: "ContinuousImprovementCycle", roles: ["ADMIN", "QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR"] },
      async (tx, actor) => {
        const created = await tx.continuousImprovementCycle.create({
          data: {
            program: data.program, academicYear: data.academicYear,
            planJson: (Object.keys(data.planJson).length ? data.planJson : CI_PLAN_TEMPLATE) as never,
            ownerId: data.ownerId, linkedOutcomeCode: data.linkedOutcomeCode ?? null,
          },
          select: { id: true },
        });
        void actor;
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

async function stageUpdate(
  cycleId: string,
  action: "ci.plan.update" | "ci.do.update" | "ci.check.update" | "ci.act.update",
  allowedStatuses: string[],
  apply: (tx: import("@/generated/prisma/client").Prisma.TransactionClient) => Promise<{ id: string }>,
): Promise<ActionResult<{ id: string }>> {
  const { cycle } = await assertOwnerOrQA(cycleId);
  if (!allowedStatuses.includes(cycle.cycleStatus)) {
    return { ok: false, error: { code: "INVALID_STAGE", status: 409, message: `Stage update not allowed while cycle is ${cycle.cycleStatus}.` } };
  }
  const row = await withAudit(
    { action, entityType: "ContinuousImprovementCycle", roles: ["ADMIN", "QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR"] },
    async (tx) => ({ entityId: cycleId, value: await apply(tx) }),
  );
  return { ok: true, data: row };
}

export async function updatePlan(cycleId: string, planJson: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const plan = z.object({}).passthrough().parse(planJson);
    return await stageUpdate(cycleId, "ci.plan.update", ["PLAN"], async (tx) => {
      return tx.continuousImprovementCycle.update({ where: { id: cycleId }, data: { planJson: plan as never }, select: { id: true } });
    });
  } catch (err) { return fail(err); }
}

export async function advanceToDo(cycleId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { cycle } = await assertOwnerOrQA(cycleId);
    const plan = (cycle.planJson as { goals?: { metric?: string }[] } | null) ?? {};
    if (!plan.goals?.some((g) => g.metric)) {
      return { ok: false, error: { code: "PLAN_INCOMPLETE", status: 422, message: "Plan needs at least one goal with a metric before DO." } };
    }
    const row = await withAudit(
      { action: "ci.advance.do", entityType: "ContinuousImprovementCycle", roles: ["ADMIN", "QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR"] },
      async (tx) => {
        const updated = await tx.continuousImprovementCycle.update({
          where: { id: cycleId }, data: { cycleStatus: "DO" }, select: { id: true },
        });
        return { entityId: cycleId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateDo(cycleId: string, doJson: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({
      implementedActions: z.array(z.string()).optional(),
      startDate: z.string().optional(), endDate: z.string().optional(),
    }).passthrough().parse(doJson);
    return await stageUpdate(cycleId, "ci.do.update", ["DO"], async (tx) => {
      return tx.continuousImprovementCycle.update({ where: { id: cycleId }, data: { doJson: parsed as never }, select: { id: true } });
    });
  } catch (err) { return fail(err); }
}

export async function advanceToCheck(cycleId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { cycle } = await assertOwnerOrQA(cycleId);
    const doJson = (cycle.doJson as { startDate?: string; endDate?: string } | null) ?? {};
    if (!doJson.startDate || !doJson.endDate) {
      return { ok: false, error: { code: "DO_INCOMPLETE", status: 422, message: "DO stage needs startDate and endDate before CHECK." } };
    }
    const row = await withAudit(
      { action: "ci.advance.check", entityType: "ContinuousImprovementCycle", roles: ["ADMIN", "QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR"] },
      async (tx) => {
        const updated = await tx.continuousImprovementCycle.update({
          where: { id: cycleId }, data: { cycleStatus: "CHECK" }, select: { id: true },
        });
        return { entityId: cycleId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateCheck(cycleId: string, checkJson: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({
      measuredResults: z.string().optional(),
      outcomeAttainmentDelta: z.coerce.number().optional(),
    }).passthrough().parse(checkJson);
    const { cycle } = await assertOwnerOrQA(cycleId);
    let delta = parsed.outcomeAttainmentDelta;
    if (cycle.linkedOutcomeCode && delta === undefined) {
      // Auto-populate from Phase 6 attainment over a sampled program cohort.
      const sample = await prisma.student.findMany({
        where: { program: cycle.program, softDeleted: false }, select: { id: true }, take: 25,
      }).catch(() => []);
      const ratios: number[] = [];
      for (const s of sample) {
        const rows = await computeOutcomeAttainment(s.id).catch(() => []);
        const hit = rows.find((r) => r.programOutcome.code === cycle.linkedOutcomeCode);
        if (hit) ratios.push(hit.attainmentRatio);
      }
      delta = ratios.length ? Math.round((ratios.reduce((a, b) => a + b, 0) / ratios.length) * 1000) / 1000 : 0;
    }
    return await stageUpdate(cycleId, "ci.check.update", ["CHECK"], async (tx) => {
      const merged = { ...(parsed as Record<string, unknown>), outcomeAttainmentDelta: delta ?? null };
      return tx.continuousImprovementCycle.update({ where: { id: cycleId }, data: { checkJson: merged as never }, select: { id: true } });
    });
  } catch (err) { return fail(err); }
}

export async function advanceToAct(cycleId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { cycle } = await assertOwnerOrQA(cycleId);
    const check = (cycle.checkJson as { measuredResults?: string } | null) ?? {};
    if (!check.measuredResults) {
      return { ok: false, error: { code: "CHECK_INCOMPLETE", status: 422, message: "measuredResults required before ACT." } };
    }
    const row = await withAudit(
      { action: "ci.advance.act", entityType: "ContinuousImprovementCycle", roles: ["ADMIN", "QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR"] },
      async (tx) => {
        const updated = await tx.continuousImprovementCycle.update({
          where: { id: cycleId }, data: { cycleStatus: "ACT" }, select: { id: true },
        });
        return { entityId: cycleId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateAct(cycleId: string, actJson: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({
      decisions: z.array(z.string()).optional(),
      standardizations: z.array(z.string()).optional(),
      nextIteration: z.string().optional(),
    }).passthrough().parse(actJson);
    return await stageUpdate(cycleId, "ci.act.update", ["ACT"], async (tx) => {
      return tx.continuousImprovementCycle.update({ where: { id: cycleId }, data: { actJson: parsed as never }, select: { id: true } });
    });
  } catch (err) { return fail(err); }
}

export async function closeCICycle(cycleId: string, input?: { evidenceBlobUrls?: string[] }): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN", "QUALITY_ASSURANCE_OFFICER");
    const cycle = await prisma.continuousImprovementCycle.findUniqueOrThrow({ where: { id: cycleId } });
    const row = await withAudit(
      { action: "ci.cycle.close", entityType: "ContinuousImprovementCycle", roles: ["ADMIN", "QUALITY_ASSURANCE_OFFICER"] },
      async (tx) => {
        const existing = (cycle.evidenceBlobUrlsJson as string[] | null) ?? [];
        const updated = await tx.continuousImprovementCycle.update({
          where: { id: cycleId },
          data: {
            cycleStatus: "CLOSED", completedAt: new Date(),
            evidenceBlobUrlsJson: [...existing, ...(input?.evidenceBlobUrls ?? [])] as never,
          },
          select: { id: true },
        });
        return { entityId: cycleId, value: updated };
      },
    );
    await notify({
      recipientId: cycle.ownerId, type: "ci.closed",
      title: "CI cycle closed",
      body: `${cycle.program} ${cycle.academicYear} continuous improvement cycle closed.`,
      email: true,
    }).catch(() => undefined);
    revalidateTag("ci-log", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function attachEvidence(cycleId: string, file: { name: string; type: string; size: number; bytes: number[] }): Promise<ActionResult<{ id: string; url: string }>> {
  try {
    const { cycle } = await assertOwnerOrQA(cycleId);
    const mime = z.enum(["application/pdf", "image/jpeg", "image/png"]).parse(file.type);
    const url = await storeFile(
      `ci-cycles/${cycle.program}/${cycleId}/${Date.now()}-${file.name.replace(/[^\w.\- ]/g, "_")}`,
      new Uint8Array(file.bytes), mime,
    );
    const existing = (cycle.evidenceBlobUrlsJson as string[] | null) ?? [];
    const row = await withAudit(
      { action: "ci.evidence.attach", entityType: "ContinuousImprovementCycle", roles: ["ADMIN", "QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR"] },
      async (tx) => {
        const updated = await tx.continuousImprovementCycle.update({
          where: { id: cycleId },
          data: { evidenceBlobUrlsJson: [...existing, url] as never },
          select: { id: true },
        });
        return { entityId: cycleId, value: updated };
      },
    );
    return { ok: true, data: { id: row.id, url } };
  } catch (err) { return fail(err); }
}

/** Draft next-cycle plan from actJson.nextIteration (pure; audited only on create). */
export async function suggestNextCICycle(cycleId: string): Promise<Record<string, unknown>> {
  const cycle = await prisma.continuousImprovementCycle.findUniqueOrThrow({ where: { id: cycleId } });
  const act = (cycle.actJson as { nextIteration?: string; decisions?: string[] } | null) ?? {};
  const year = new Date().getFullYear();
  return {
    program: cycle.program,
    academicYear: `${year}-${year + 1}`,
    ownerId: cycle.ownerId,
    linkedOutcomeCode: cycle.linkedOutcomeCode ?? undefined,
    planJson: {
      goals: [{ goal: act.nextIteration ?? "Continue improvement", metric: "outcome attainment ratio" }],
      outcomes: cycle.linkedOutcomeCode ? [cycle.linkedOutcomeCode] : [],
      metrics: ["outcome attainment ratio"],
      owner: cycle.ownerId,
      timeline: "One academic year",
      carriedFrom: cycleId,
    },
  };
}

export async function getCICycle(cycleId: string) {
  await assertOwnerOrQA(cycleId);
  return prisma.continuousImprovementCycle.findUniqueOrThrow({ where: { id: cycleId } });
}

