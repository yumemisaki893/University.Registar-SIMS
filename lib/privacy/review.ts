"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAudit } from "@/lib/audit/wrap";
import { toActionError } from "@/lib/auth/errors";
import { notifyStudent } from "@/lib/notifications/send";
import { studentRectifySchema } from "@/lib/sis/schemas";
import type { Prisma } from "@/generated/prisma/client";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  return toActionError(err);
}

/**
 * Approve a pending rectification (Admin only): applies the requested changes
 * to the student record and marks the request APPROVED in one transaction.
 * (updateStudent's own withAudit would nest transactions — this applies the
 * pre-validated subset directly inside the approve tx instead, same effect.)
 */
export async function approveRectification(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const request = await prisma.rectificationRequest.findUnique({ where: { id } });
    if (!request) throw new Error("Rectification request not found.");
    if (request.status !== "PENDING") throw new Error(`Request already ${request.status}.`);
    const changes = studentRectifySchema.parse(request.changesJson);
    const beforeStudent = await prisma.student.findUnique({ where: { id: request.studentId } });
    if (!beforeStudent) throw new Error("Student not found.");

    const result = await withAudit(
      {
        action: "rectification.approve",
        entityType: "RectificationRequest",
        roles: ["ADMIN"],
        loadBefore: async () => ({ requestId: id, student: beforeStudent, changes }),
      },
      async (tx, actor) => {
        await tx.student.update({
          where: { id: request.studentId },
          data: {
            ...(changes.firstName !== undefined ? { firstName: changes.firstName } : {}),
            ...(changes.middleName !== undefined ? { middleName: changes.middleName } : {}),
            ...(changes.lastName !== undefined ? { lastName: changes.lastName } : {}),
            ...(changes.suffix !== undefined ? { suffix: changes.suffix } : {}),
            ...(changes.email !== undefined ? { email: changes.email } : {}),
            ...(changes.phone !== undefined ? { phone: changes.phone } : {}),
            ...(changes.address !== undefined ? { address: changes.address } : {}),
            ...(changes.dateOfBirth !== undefined ? { dateOfBirth: changes.dateOfBirth } : {}),
            ...(changes.gender !== undefined ? { gender: changes.gender } : {}),
            updatedById: actor.id,
          } as Prisma.StudentUpdateInput,
        });
        await tx.rectificationRequest.update({
          where: { id },
          data: { status: "APPROVED", reviewedBy: actor.id, reviewedAt: new Date() },
        });
        return { entityId: id, value: { id } };
      },
    );

    await notifyStudent(request.studentId, {
      type: "rectification.approved",
      title: "Correction approved",
      body: "Your requested correction has been approved and applied.",
      linkUrl: `/students/${request.studentId}`,
      email: true,
    }).catch(() => undefined);

    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function rejectRectification(id: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsedReason = z.string().trim().min(1, "A rejection reason is required.").parse(reason);
    const request = await prisma.rectificationRequest.findUnique({ where: { id } });
    if (!request) throw new Error("Rectification request not found.");
    if (request.status !== "PENDING") throw new Error(`Request already ${request.status}.`);

    await withAudit(
      { action: "rectification.reject", entityType: "RectificationRequest", roles: ["ADMIN"] },
      async (tx, actor) => {
        await tx.rectificationRequest.update({
          where: { id },
          data: { status: "REJECTED", reviewedBy: actor.id, reviewedAt: new Date() },
        });
        return { entityId: id, value: { id, reason: parsedReason } };
      },
    );

    await notifyStudent(request.studentId, {
      type: "rectification.rejected",
      title: "Correction request update",
      body: `Your correction request was rejected: ${parsedReason}`,
      linkUrl: `/students/${request.studentId}`,
      email: true,
    }).catch(() => undefined);

    return { ok: true, data: { id } };
  } catch (err) {
    return fail(err);
  }
}
