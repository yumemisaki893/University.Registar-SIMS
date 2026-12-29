"use server";

import { z } from "zod";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { notifyStudent } from "@/lib/notifications/send";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

class MappedSubjectRequiredError extends Error {
  readonly code = "MAPPED_SUBJECT_REQUIRED" as const;
  constructor() {
    super("Approving a transfer credit requires a mapped local subject (mappedSubjectId).");
    this.name = "MappedSubjectRequiredError";
  }
}

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof MappedSubjectRequiredError) {
    return { ok: false, error: { code: "MAPPED_SUBJECT_REQUIRED", status: 422, message: err.message } };
  }
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  return toActionError(err);
}

const submitSchema = z.object({
  studentId: z.string().min(1),
  externalInstitution: z.string().trim().min(1),
  externalSubjectCode: z.string().trim().min(1),
  externalSubjectTitle: z.string().trim().min(1),
  externalUnits: z.coerce.number().int().min(1),
  externalGrade: z.string().trim().min(1),
  externalSchoolYear: z.string().trim().min(1),
  mappedSubjectId: z.string().optional(),
  documentBlobUrl: z.string().url().optional(),
});

export async function submitTransferCredit(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = submitSchema.parse(input);
    const result = await withAudit(
      { action: "transfer.submit", entityType: "TransferCredit", roles: ["ADMIN", "REGISTRAR"] },
      async (tx) => {
        const row = await tx.transferCredit.create({ data, select: { id: true } });
        return { entityId: row.id, value: { id: row.id } };
      },
    );
    await notifyStudent(data.studentId, {
      type: "transfer.submitted",
      title: "Transfer credit received",
      body: `Your transfer credit from ${data.externalInstitution} was submitted for evaluation.`,
      linkUrl: `/students/${data.studentId}?tab=transfer`,
    }).catch(() => undefined);
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

const evaluateSchema = z.object({
  status: z.enum(["APPROVED", "REJECTED"]),
  mappedSubjectId: z.string().optional(),
  evaluationNote: z.string().trim().optional(),
});

export async function evaluateTransferCredit(
  id: string,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("REGISTRAR");
    const data = evaluateSchema.parse(input);
    const before = await prisma.transferCredit.findUniqueOrThrow({ where: { id } });
    if (before.status !== "SUBMITTED" && before.status !== "UNDER_REVIEW") {
      return { ok: false, error: { code: "INVALID_TRANSITION", status: 409, message: `Credit already ${before.status}.` } };
    }
    if (data.status === "APPROVED" && !data.mappedSubjectId) throw new MappedSubjectRequiredError();
    await withAudit(
      { action: "transfer.evaluate", entityType: "TransferCredit", roles: ["REGISTRAR"], loadBefore: async () => before },
      async (tx, actor) => {
        await tx.transferCredit.update({
          where: { id },
          data: {
            status: data.status,
            mappedSubjectId: data.mappedSubjectId ?? before.mappedSubjectId,
            evaluationNote: data.evaluationNote ?? null,
            evaluatedById: actor.id,
            evaluatedAt: new Date(),
          },
        });
        return { entityId: id, value: { id } };
      },
    );
    revalidateTag("degree-audit", "max");
    revalidateTag(`degree-audit-student-${before.studentId}`, "max");
    if (before.studentId) await notifyStudent(before.studentId, {
      type: "transfer.evaluated",
      title: "Transfer credit evaluated",
      body: `Your ${before.externalSubjectCode} credit from ${before.externalInstitution} was ${data.status.toLowerCase()}.`,
      linkUrl: `/students/${before.studentId}?tab=transfer`,
      email: true,
    }).catch(() => undefined);
    return { ok: true, data: { id } };
  } catch (err) {
    return fail(err);
  }
}
