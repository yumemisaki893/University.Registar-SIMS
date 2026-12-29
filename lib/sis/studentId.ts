import type { Prisma } from "@/generated/prisma/client";

/** Pure formatter: generateStudentId(2026, 1) → "2026-0001". */
export function generateStudentId(year: number, sequence: number): string {
  return `${year}-${String(sequence).padStart(4, "0")}`;
}

/**
 * Allocates the next sequence for `year` inside the caller's transaction using
 * StudentIdCounter, so concurrent creates cannot collide.
 * Must be called with a transaction client (`tx` from withAudit/prisma.$transaction).
 */
export async function nextStudentId(tx: Prisma.TransactionClient, year: number): Promise<string> {
  const counter = await tx.studentIdCounter.upsert({
    where: { year },
    update: { lastValue: { increment: 1 } },
    create: { year, lastValue: 1 },
  });
  return generateStudentId(year, counter.lastValue);
}
