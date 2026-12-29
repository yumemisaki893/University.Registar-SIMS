"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAudit } from "@/lib/audit/wrap";
import type { Prisma } from "@/generated/prisma/client";
import { notifyStudent } from "@/lib/notifications/send";

const rectificationInput = z.object({
  studentId: z.string().min(1),
  changes: z.record(z.string(), z.unknown()).refine((v) => Object.keys(v).length > 0, {
    message: "changes must not be empty",
  }),
});

/**
 * Creates a PENDING RectificationRequest (Admin or Registrar).
 * The mutation and its AuditLog row commit atomically via withAudit.
 * Approval/rejection (reviewedBy/reviewedAt) is a later phase.
 */
export async function requestRectification(
  studentId: string,
  changes: Record<string, unknown>,
): Promise<{ id: string; status: string; studentId: string }> {
  const input = rectificationInput.parse({ studentId, changes });

  const result = await withAudit<{ id: string; status: string; studentId: string }>(
    {
      action: "privacy.rectification.request",
      entityType: "Student",
      roles: ["ADMIN", "REGISTRAR"],
      loadBefore: async () =>
        prisma.student.findUnique({
          where: { id: input.studentId },
          select: { id: true, firstName: true, lastName: true, email: true },
        }),
      loadAfter: async (_tx, _actor, value) => value,
    },
    async (tx, actor) => {
      const row = await tx.rectificationRequest.create({
        data: {
          studentId: input.studentId,
          requestedBy: actor.id,
          changesJson: input.changes as Prisma.InputJsonValue,
          status: "PENDING",
        },
      });
      return { entityId: row.studentId, value: { id: row.id, status: row.status, studentId: row.studentId } };
    },
  );
  await notifyStudent(input.studentId, {
    type: "rectification.requested",
    title: "Correction request received",
    body: "Your correction request is pending review.",
    linkUrl: `/students/${input.studentId}`,
  }).catch(() => undefined);
  return result;
}
