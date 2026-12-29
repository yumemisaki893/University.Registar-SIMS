import "server-only";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import type { CurrentUser } from "@/lib/auth/session";
import { writeAudit, type AuditAction } from "@/lib/audit/log";
import type { Prisma, Role } from "@/generated/prisma/client";

export type WithAuditConfig<TValue = unknown> = {
  action: AuditAction;
  entityType: string;
  roles: Role[];
  /** Phase 15: department/campus scope stamped onto the AuditLog row. */
  departmentId?: string | null;
  campusId?: string | null;
  contextJson?: unknown;
  /** Capture pre-mutation state (called before the transaction). */
  loadBefore?: (actor: CurrentUser) => Promise<unknown>;
  /**
   * Capture post-mutation state. Runs INSIDE the transaction with the handler's
   * return value, so the snapshot matches exactly what committed.
   */
  loadAfter?: (
    tx: Prisma.TransactionClient,
    actor: CurrentUser,
    value: TValue,
  ) => Promise<unknown>;
};

export type AuditedHandler<TValue> = (
  tx: Prisma.TransactionClient,
  actor: CurrentUser,
) => Promise<{ entityId?: string | null; value: TValue }>;

/**
 * Atomic audited Server Action body:
 * 1. requireRole (server-side, mandatory)
 * 2. loadBefore snapshot
 * 3. handler inside prisma.$transaction
 * 4. loadAfter snapshot (inside tx)
 * 5. AuditLog row written in the SAME transaction — both commit or both roll back.
 *
 * Usage inside a Server Action:
 *   return withAudit({ action: "student.create", entityType: "Student", roles: ["ADMIN"] },
 *     async (tx, actor) => { const s = await tx.student.create({...}); return { entityId: s.id, value: s }; });
 */
export async function withAudit<TValue>(
  config: WithAuditConfig<TValue>,
  handler: AuditedHandler<TValue>,
): Promise<TValue> {
  const actor = await requireRole(...config.roles);
  const before = config.loadBefore ? await config.loadBefore(actor) : undefined;

  return prisma.$transaction(async (tx) => {
    const { entityId, value } = await handler(tx, actor);
    const after = config.loadAfter ? await config.loadAfter(tx, actor, value) : value;
    await writeAudit({
      actorId: actor.id,
      action: config.action,
      entityType: config.entityType,
      entityId: entityId ?? null,
      before,
      after,
      tx,
      departmentId: config.departmentId ?? null,
      campusId: config.campusId ?? null,
      actorRole: actor.role,
      outcome: "SUCCESS",
      contextJson: config.contextJson,
    });
    return value;
  });
}
