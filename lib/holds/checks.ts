import "server-only";
import { prisma } from "@/lib/prisma";
import { HeldError } from "@/lib/auth/errors";

export type HoldResource = "enrollment" | "documents" | "graduation" | "id";

export async function getActiveHolds(studentId: string) {
  return prisma.hold.findMany({
    where: { studentId, releasedAt: null },
    orderBy: { createdAt: "desc" },
  });
}

/**
 * Hard gate: throws HeldError (code HELD) if any active BLOCKING hold lists
 * `resource` in blocksJson. WARNING holds never block.
 */
export async function assertNoHold(studentId: string, resource: HoldResource): Promise<void> {
  const holds = await getActiveHolds(studentId);
  const blocking = holds.find(
    (h) => h.severity === "BLOCKING" && ((h.blocksJson as string[]) ?? []).includes(resource),
  );
  if (blocking) {
    throw new HeldError(
      `Blocked by ${blocking.type} hold: ${blocking.reason}`,
      blocking.type,
      blocking.reason,
    );
  }
}

/** Any active BLOCKING FINANCIAL hold (Honorable Dismissal gate). */
export async function assertNoFinancialHold(studentId: string): Promise<void> {
  const holds = await getActiveHolds(studentId);
  const financial = holds.find((h) => h.severity === "BLOCKING" && h.type === "FINANCIAL");
  if (financial) {
    throw new HeldError(`Blocked by FINANCIAL hold: ${financial.reason}`, financial.type, financial.reason);
  }
}
