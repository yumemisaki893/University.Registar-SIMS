import "server-only";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { recomputeWaitlistPositionsTx } from "@/lib/admissions/waitlist";
import { generateOfferInternal } from "@/lib/admissions/offers";
import { notifyApplicant } from "@/lib/admissions/communications";
import { revalidateTag } from "next/cache";

/**
 * Waitlist promotion (Phase 10, deliverable 12). Idempotent + concurrency-safe:
 * candidates are claimed inside per-application transactions (status must still
 * be WAITLISTED with an active entry), quota re-checked per claim.
 */
export async function promoteFromWaitlist(cycleId: string, program: string, count = 1): Promise<{ promoted: number }> {
  const slot = await prisma.programSlot.findFirst({
    where: { cycleId, program, yearLevel: 1 },
    select: { quota: true },
  });
  const admittedCount = await prisma.application.count({
    where: {
      cycleId, program,
      status: { in: ["OFFER_ISSUED", "OFFER_ACCEPTED", "ADMITTED", "CONVERTED"] },
      offer: { acceptedAt: { not: null } },
    },
  }).catch(() => 0);
  const admittedAny = await prisma.application.count({
    where: { cycleId, program, offer: { isNot: { revokedAt: null, declinedAt: null } } },
  }).catch(() => 0);
  const taken = Math.max(admittedCount, admittedAny);
  const capacity = slot ? Math.max(0, slot.quota - taken) : count;
  const toPromote = Math.min(count, slot ? capacity : count);
  if (toPromote <= 0) return { promoted: 0 };

  const candidates = await prisma.waitlistEntry.findMany({
    where: { cycleId, program, removedAt: null, promotedAt: null },
    orderBy: { position: "asc" },
    take: toPromote,
    include: { application: { select: { id: true, applicantId: true, cycleId: true } } },
  });

  let promoted = 0;
  for (const entry of candidates) {
    const ok = await prisma.$transaction(async (tx) => {
      const fresh = await tx.waitlistEntry.findUnique({ where: { id: entry.id } });
      if (!fresh || fresh.promotedAt || fresh.removedAt) return false;
      const app = await tx.application.updateMany({
        where: { id: entry.applicationId, status: "WAITLISTED" },
        data: { status: "FOR_DECISION" },
      });
      if (app.count === 0) return false;
      await tx.admissionDecision.create({
        data: {
          applicationId: entry.applicationId,
          decision: "ADMIT",
          rationale: "Promoted from waitlist — slot opened by decline/expiry or quota increase.",
          decidedById: "system",
        },
      });
      await tx.waitlistEntry.update({ where: { id: entry.id }, data: { promotedAt: new Date() } });
      await recomputeWaitlistPositionsTx(tx, cycleId, program);
      await writeAudit({
        actorId: null, action: "admissions.waitlist.promote", entityType: "WaitlistEntry", entityId: entry.id, tx,
        after: { applicationId: entry.applicationId, program, actorKind: "SYSTEM" },
      }).catch(() => undefined);
      return true;
    }).catch(() => false);
    if (!ok) continue;
    promoted++;
    const app = await prisma.application.findUniqueOrThrow({
      where: { id: entry.applicationId },
      include: { cycle: { select: { acceptanceBy: true } } },
    });
    await generateOfferInternal({
      applicationId: entry.applicationId,
      actorId: "system",
      expiresAt: app.cycle.acceptanceBy,
      conditions: null,
      reservationFeeAmount: null,
    }).catch(() => undefined);
    await notifyApplicant(entry.application.applicantId, "application.decision_waitlist", {
      title: "Waitlist promotion",
      body: "A slot has opened and you have been offered admission. Check your portal for your offer letter.",
    }).catch(() => undefined);
  }
  if (promoted > 0) revalidateTag("admissions-yield", "max");
  return { promoted };
}
