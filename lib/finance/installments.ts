"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { dec } from "@/lib/finance/money";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  return toActionError(err);
}

const planSchema = z.object({
  kind: z.enum(["FULL", "SEMESTRAL", "QUARTERLY", "MONTHLY"]),
  count: z.coerce.number().int().min(1).max(12).optional(),
  firstDueDate: z.coerce.date(),
  intervalDays: z.coerce.number().int().min(1).default(30),
  force: z.boolean().default(false),
});

function planCount(kind: string, count?: number): number {
  if (kind === "FULL") return 1;
  if (kind === "SEMESTRAL") return 2;
  if (kind === "QUARTERLY") return 3;
  return count ?? 5;
}

export async function generateInstallments(
  assessmentId: string,
  planInput: unknown,
): Promise<ActionResult<{ count: number }>> {
  try {
    await requireRole("FINANCE", "ADMIN", "REGISTRAR");
    const plan = planSchema.parse(planInput);
    const assessment = await prisma.feeAssessment.findUniqueOrThrow({ where: { id: assessmentId } });
    const existing = await prisma.installment.findMany({ where: { assessmentId } });
    const hasPayments = existing.some((i) => i.amountPaid.gt(0)) || assessment.amountPaid.gt(0);
    if (existing.length > 0 && !plan.force) throw new Error("Installments already exist (pass force to regenerate).");
    if (hasPayments) throw new Error("Cannot regenerate installments after payments were allocated.");

    const n = planCount(plan.kind, plan.count);
    const total = assessment.totalAssessed;
    const per = total.div(n);
    const rows = Array.from({ length: n }, (_, i) => {
      const isLast = i === n - 1;
      const amountDue = isLast ? total.minus(per.mul(n - 1)) : per;
      const due = new Date(plan.firstDueDate);
      due.setDate(due.getDate() + i * plan.intervalDays);
      return { assessmentId, sequence: i + 1, dueDate: due, amountDue: amountDue.toFixed(2) as never };
    });

    const result = await withAudit(
      {
        action: plan.force && existing.length ? "installment.regenerate" : "installment.generate",
        entityType: "FeeAssessment",
        roles: ["FINANCE", "ADMIN", "REGISTRAR"],
        loadBefore: async () => ({ existingCount: existing.length }),
      },
      async (tx) => {
        if (existing.length) await tx.installment.deleteMany({ where: { assessmentId } });
        await tx.installment.createMany({ data: rows });
        await tx.feeAssessment.update({
          where: { id: assessmentId },
          data: { paymentTermJson: { kind: plan.kind, count: n, firstDueDate: plan.firstDueDate.toISOString(), intervalDays: plan.intervalDays } as never },
        });
        return { entityId: assessmentId, value: { count: n } };
      },
    );
    void dec;
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}
