"use server";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { writeAudit } from "@/lib/audit/log";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";

type Tx = Prisma.TransactionClient;

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  return toActionError(err);
}

/**
 * INVARIANT: WaitlistEntry.position values are contiguous integers 1..N per
 * (cycleId, program) among non-removed entries. Every mutation that adds,
 * promotes, or removes an entry calls recomputeWaitlistPositionsTx inside the
 * same transaction, so gaps never persist. Positions are assigned from a
 * per-(cycle,program) counter (monotonic append), then compacted.
 */
export async function recomputeWaitlistPositionsTx(
  tx: Tx,
  cycleId: string,
  program: string,
): Promise<void> {
  const rows = await tx.waitlistEntry.findMany({
    where: { cycleId, program, removedAt: null, promotedAt: null },
    orderBy: [{ position: "asc" }, { addedAt: "asc" }],
    select: { id: true },
  });
  for (let i = 0; i < rows.length; i++) {
    await tx.waitlistEntry.update({ where: { id: rows[i]!.id }, data: { position: i + 1 } });
  }
}

export async function addToWaitlistTx(
  tx: Tx,
  applicationId: string,
  actorId: string,
): Promise<{ position: number }> {
  const app = await tx.application.findUniqueOrThrow({
    where: { id: applicationId },
    select: { cycleId: true, program: true },
  });
  const counter = await tx.waitlistPositionCounter.upsert({
    where: { cycleId_program: { cycleId: app.cycleId, program: app.program } },
    update: { lastValue: { increment: 1 } },
    create: { cycleId: app.cycleId, program: app.program, lastValue: 1 },
  });
  const entry = await tx.waitlistEntry.upsert({
    where: { applicationId },
    update: { removedAt: null, removalReason: null, promotedAt: null, position: counter.lastValue },
    create: { applicationId, cycleId: app.cycleId, program: app.program, position: counter.lastValue },
  });
  await recomputeWaitlistPositionsTx(tx, app.cycleId, app.program);
  const fresh = await tx.waitlistEntry.findUniqueOrThrow({ where: { id: entry.id } });
  await writeAudit({
    actorId, action: "admissions.waitlist.add", entityType: "WaitlistEntry", entityId: entry.id, tx,
    after: { applicationId, position: fresh.position, program: app.program },
  }).catch(() => undefined);
  return { position: fresh.position };
}

export async function getWaitlist(cycleId: string, program: string): Promise<ActionResult<Record<string, unknown>[]>> {
  try {
    await requireRole("ADMIN", "ADMISSIONS_OFFICER", "ADMISSIONS_EVALUATOR");
    const rows = await prisma.waitlistEntry.findMany({
      where: { cycleId, program, removedAt: null, promotedAt: null },
      orderBy: { position: "asc" },
      include: { application: { include: { applicant: { select: { firstName: true, lastName: true, email: true } } } } },
    });
    return { ok: true, data: JSON.parse(JSON.stringify(rows)) as Record<string, unknown>[] };
  } catch (err) { return fail(err); }
}

export async function removeFromWaitlist(applicationId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { reason: r } = z.object({ reason: z.string().trim().min(1, "A reason is required.") }).parse({ reason });
    const actor = await requireRole("ADMIN", "ADMISSIONS_OFFICER");
    await prisma.$transaction(async (tx) => {
      const entry = await tx.waitlistEntry.findUniqueOrThrow({ where: { applicationId } });
      await tx.waitlistEntry.update({ where: { id: entry.id }, data: { removedAt: new Date(), removalReason: r } });
      await recomputeWaitlistPositionsTx(tx, entry.cycleId, entry.program);
      await writeAudit({
        actorId: actor.id, action: "admissions.waitlist.remove", entityType: "WaitlistEntry", entityId: entry.id, tx,
        after: { applicationId, reason: r },
      });
    });
    return { ok: true, data: { id: applicationId } };
  } catch (err) { return fail(err); }
}

export async function recomputeWaitlistPositions(cycleId: string, program: string): Promise<ActionResult<{ count: number }>> {
  try {
    const actor = await requireRole("ADMIN", "ADMISSIONS_OFFICER");
    const count = await prisma.$transaction(async (tx) => {
      const before = await tx.waitlistEntry.count({ where: { cycleId, program, removedAt: null, promotedAt: null } });
      await recomputeWaitlistPositionsTx(tx, cycleId, program);
      await writeAudit({
        actorId: actor.id, action: "admissions.waitlist.recompute", entityType: "WaitlistEntry", entityId: null, tx,
        after: { cycleId, program, count: before },
      });
      return before;
    });
    return { ok: true, data: { count } };
  } catch (err) { return fail(err); }
}
