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

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  return toActionError(err);
}

const createHoldSchema = z.object({
  studentId: z.string().min(1),
  type: z.enum(["FINANCIAL", "LIBRARY", "DISCIPLINARY", "MEDICAL", "ADMINISTRATIVE", "ACADEMIC"]),
  reason: z.string().trim().min(1),
  severity: z.enum(["WARNING", "BLOCKING"]).default("BLOCKING"),
  blocks: z.array(z.enum(["enrollment", "documents", "graduation", "id"])).min(1),
});

export async function createHold(
  studentId: string,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    const data = createHoldSchema.parse({ studentId, ...(input as Record<string, unknown>) });
    const student = await prisma.student.findUniqueOrThrow({ where: { id: studentId } });
    void student;
    const result = await withAudit(
      { action: "hold.create", entityType: "Hold", roles: ["ADMIN"] },
      async (tx, actor) => {
        const row = await tx.hold.create({
          data: {
            studentId,
            type: data.type,
            reason: data.reason,
            severity: data.severity,
            blocksJson: data.blocks as never,
            createdById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: row.id, value: { id: row.id } };
      },
    );
    revalidateTag(`degree-audit-student-${studentId}`, "max");
    revalidateTag("degree-audit", "max");
    if (data.severity === "BLOCKING") {
      await notifyStudent(studentId, {
        type: "hold.created",
        title: "Hold placed on your account",
        body: `${data.type} hold: ${data.reason} (blocks: ${data.blocks.join(", ")})`,
        linkUrl: `/students/${studentId}?tab=holds`,
        email: true,
      }).catch(() => undefined);
    }
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function releaseHold(
  holdId: string,
  reason: string,
): Promise<ActionResult<{ id: string }>> {
  try {
    const parsedReason = z.string().trim().min(1, "A release reason is required.").parse(reason);
    const before = await prisma.hold.findUnique({ where: { id: holdId } });
    if (!before) throw new Error("Hold not found.");
    if (before.releasedAt) throw new Error("Hold already released.");
    await withAudit(
      { action: "hold.release", entityType: "Hold", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx, actor) => {
        await tx.hold.update({
          where: { id: holdId },
          data: { releasedAt: new Date(), releasedById: actor.id, releaseReason: parsedReason },
        });
        return { entityId: holdId, value: { id: holdId } };
      },
    );
    revalidateTag(`degree-audit-student-${before.studentId}`, "max");
    revalidateTag("degree-audit", "max");
    await notifyStudent(before.studentId, {
      type: "hold.released",
      title: "Hold released",
      body: `Your ${before.type} hold was released: ${parsedReason}`,
      linkUrl: `/students/${before.studentId}?tab=holds`,
      email: true,
    }).catch(() => undefined);
    return { ok: true, data: { id: holdId } };
  } catch (err) {
    return fail(err);
  }
}

export async function listHolds(filter?: { studentId?: string; activeOnly?: boolean }): Promise<ActionResult<Record<string, unknown>[]>> {
  try {
    await requireRole("ADMIN", "REGISTRAR");
    const rows = await prisma.hold.findMany({
      where: {
        ...(filter?.studentId ? { studentId: filter.studentId } : {}),
        ...(filter?.activeOnly ? { releasedAt: null } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 500,
      include: { student: { select: { studentId: true, firstName: true, lastName: true, program: true } } },
    });
    return { ok: true, data: JSON.parse(JSON.stringify(rows)) as Record<string, unknown>[] };
  } catch (err) {
    return fail(err);
  }
}
