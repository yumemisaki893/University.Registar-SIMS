import "server-only";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { notifyStudent } from "@/lib/notifications/send";
import { dec } from "@/lib/finance/money";

/**
 * Financial-hold evaluator (system actor). Desired holds are derived from
 * FinancialHoldConfig rules; missing system holds are created, obsolete ones
 * released. Manual holds (createdById != 'system') are never touched.
 * AuditLog.userId is an FK (no 'system' user) → actorId null + actorKind metadata.
 */
export async function evaluateFinancialHolds(studentId: string): Promise<{ created: number; released: number }> {
  const configs = await prisma.financialHoldConfig.findMany({ where: { isActive: true } });
  if (configs.length === 0) return { created: 0, released: 0 };
  const now = new Date();

  const desired: { key: string; configId: string; trigger: string; reason: string; blocks: string[] }[] = [];

  for (const cfg of configs) {
    const blocks = (cfg.blocksJson as string[]) ?? ["enrollment", "graduation"];
    if (cfg.trigger === "BALANCE_THRESHOLD" && cfg.thresholdAmount) {
      const assessments = await prisma.feeAssessment.findMany({
        where: { studentId, balance: { gt: 0 }, status: { notIn: ["CANCELLED", "WRITTEN_OFF"] } },
        include: { term: true },
      });
      for (const a of assessments) {
        const pastDueDays = Math.floor((now.getTime() - a.term.endDate.getTime()) / 86400000);
        if (a.balance.gt(cfg.thresholdAmount) && pastDueDays > cfg.gracePeriodDays) {
          desired.push({
            key: `BALANCE_THRESHOLD:${a.id}`,
            configId: cfg.id,
            trigger: cfg.trigger,
            reason: `Outstanding balance ${a.balance.toFixed(2)} past due (${pastDueDays} days, term ${a.term.code})`,
            blocks,
          });
        }
      }
    }
    if (cfg.trigger === "PAST_DUE_INSTALLMENT") {
      const overdue = await prisma.installment.findMany({
        where: {
          assessment: { studentId },
          dueDate: { lt: now },
          status: { in: ["PENDING", "PARTIALLY_PAID"] },
        },
        include: { assessment: { select: { id: true } } },
      });
      const graceCutoff = new Date(now.getTime() - cfg.gracePeriodDays * 86400000);
      for (const inst of overdue) {
        if (inst.dueDate > graceCutoff) continue;
        desired.push({
          key: `PAST_DUE_INSTALLMENT:${inst.id}`,
          configId: cfg.id,
          trigger: cfg.trigger,
          reason: `Overdue installment #${inst.sequence} due ${inst.dueDate.toISOString().slice(0, 10)}`,
          blocks,
        });
      }
    }
    if (cfg.trigger === "UNLIQUIDATED_GRANT") {
      const grants = await prisma.scholarshipGrant.findMany({
        where: { studentId, status: { in: ["APPROVED", "DISBURSED"] }, liquidationDueAt: { lt: now } },
        include: { scholarship: { select: { code: true } } },
      });
      for (const g of grants) {
        desired.push({
          key: `UNLIQUIDATED_GRANT:${g.id}`,
          configId: cfg.id,
          trigger: cfg.trigger,
          reason: `Unliquidated ${g.scholarship.code} grant past due ${g.liquidationDueAt?.toISOString().slice(0, 10)}`,
          blocks,
        });
      }
    }
  }

  const existingSystem = await prisma.hold.findMany({
    where: { studentId, type: "FINANCIAL", createdById: "system", releasedAt: null },
  });
  const keyOf = (h: { blocksJson: unknown }) => {
    const arr = (h.blocksJson as unknown[]) ?? [];
    const found = arr.find((x) => x && typeof x === "object") as { _key?: string } | undefined;
    return found?._key ?? "";
  };
  const desiredKeys = new Set(desired.map((d) => d.key));
  const existingKeys = new Set(existingSystem.map(keyOf));

  let created = 0;
  let released = 0;
  for (const d of desired) {
    if (existingKeys.has(d.key)) continue;
    const hold = await prisma.$transaction(async (tx) => {
      const createdHold = await tx.hold.create({
        data: {
          studentId,
          type: "FINANCIAL",
          reason: d.reason,
          severity: "BLOCKING",
          blocksJson: [...d.blocks, { _key: d.key }] as never,
          createdById: "system",
        },
        select: { id: true },
      });
      await writeAudit({
        actorId: null,
        action: "hold.create",
        entityType: "Hold",
        entityId: createdHold.id,
        after: { actorKind: "system", trigger: d.trigger, configId: d.configId, reason: d.reason, blocks: d.blocks },
        tx,
      });
      return createdHold;
    });
    void hold;
    created += 1;
    await notifyStudent(studentId, {
      type: "financial.hold.created",
      title: "Financial hold placed",
      body: `${d.reason} (blocks: ${d.blocks.join(", ")}). Visit My Finances to resolve.`,
      linkUrl: "/my-finances",
      email: true,
    }).catch(() => undefined);
  }

  for (const h of existingSystem) {
    const key = keyOf(h);
    if (desiredKeys.has(key)) continue;
    await prisma.$transaction(async (tx) => {
      await tx.hold.update({
        where: { id: h.id },
        data: { releasedAt: now, releasedById: "system", releaseReason: "auto-release: condition resolved" },
      });
      await writeAudit({
        actorId: null,
        action: "hold.release",
        entityType: "Hold",
        entityId: h.id,
        before: { reason: h.reason },
        after: { actorKind: "system", releaseReason: "auto-release: condition resolved" },
        tx,
      });
    });
    released += 1;
    await notifyStudent(studentId, {
      type: "financial.hold.released",
      title: "Financial hold released",
      body: `Hold "${h.reason}" was released automatically.`,
      linkUrl: "/my-finances",
    }).catch(() => undefined);
  }
  void dec;
  return { created, released };
}
