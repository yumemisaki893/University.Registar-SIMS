import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/notifications/send";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

export function coded(code: string, status: number, message: string): Error {
  const e = new Error(message);
  Object.assign(e, { code, status });
  return e;
}

/** Next value of a named sequence (Phase 14 counters live in SequenceCounter). */
export async function nextSequence(tx: Prisma.TransactionClient, key: string): Promise<number> {
  const row = await tx.sequenceCounter.upsert({
    where: { key },
    update: { lastValue: { increment: 1 } },
    create: { key, lastValue: 1 },
  });
  return row.lastValue;
}

export const pad5 = (n: number) => String(n).padStart(5, "0");

export const CE_ADMIN_ROLES = ["ADMIN", "CE_ADMINISTRATOR"] as const;
export const PRC_ROLES = ["ADMIN", "PRC_LIAISON"] as const;

/** Notify a CE student's linked user (if any). Best-effort, never throws. */
export async function notifyCEStudent(
  ceStudentId: string,
  input: { type: string; title: string; body: string; linkUrl?: string },
): Promise<void> {
  await prisma.continuingEducationStudent
    .findUnique({ where: { id: ceStudentId }, select: { userId: true } })
    .then((row) => (row?.userId ? notify({ recipientId: row.userId, ...input }).catch(() => undefined) : undefined))
    .catch(() => undefined);
}

export async function notifyByEmail(email: string, input: { type: string; title: string; body: string; linkUrl?: string }): Promise<void> {
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } }).catch(() => null);
  if (user) await notify({ recipientId: user.id, ...input }).catch(() => undefined);
}
