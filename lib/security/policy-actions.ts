"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { conditionalAccessPolicySchema } from "@/lib/enterprise/schemas";
import { revalidateTag } from "next/cache";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err && typeof err === "object" && "code" in err && "status" in err) {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  return toActionError(err);
}

const POLICY_ROLES = ["ICT_ADMIN", "ADMIN"] as const;

export async function createConditionalAccessPolicy(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = conditionalAccessPolicySchema.parse(input);
    const row = await withAudit(
      { action: "security.policy.create", entityType: "ConditionalAccessPolicy", roles: [...POLICY_ROLES] },
      async (tx, actor) => {
        const created = await tx.conditionalAccessPolicy.create({
          data: {
            code: data.code, name: data.name, description: data.description ?? null,
            priority: data.priority,
            appliesToRolesJson: (data.appliesToRolesJson ?? null) as never,
            appliesToDepartmentsJson: (data.appliesToDepartmentsJson ?? null) as never,
            appliesToActionsJson: (data.appliesToActionsJson ?? null) as never,
            conditionJson: data.conditionJson as never,
            effect: data.effect,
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

export async function setPolicyActive(id: string, isActive: boolean): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ isActive: z.boolean() }).parse({ isActive });
    const row = await withAudit(
      { action: "security.policy.update", entityType: "ConditionalAccessPolicy", roles: [...POLICY_ROLES], contextJson: { isActive: parsed.isActive } },
      async (tx) => {
        const updated = await tx.conditionalAccessPolicy.update({ where: { id }, data: { isActive: parsed.isActive }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    revalidateTag("conditional-access", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}
