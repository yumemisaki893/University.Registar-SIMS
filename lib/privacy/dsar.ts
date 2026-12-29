"use server";

import { put } from "@vercel/blob";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { exportStudentData } from "@/lib/privacy/export";
import { erasureBlockers, hardDeleteNonCriticalStudent } from "@/lib/sis/actions";
import { notifyStudent } from "@/lib/notifications/send";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err && typeof err === "object" && "code" in err && (err as unknown as { code: string }).code === "ERASURE_BLOCKED") {
    return { ok: false, error: { code: "ERASURE_BLOCKED", status: 409, message: (err as unknown as Error).message } };
  }
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  return toActionError(err);
}

const submitSchema = z.object({
  studentId: z.string().min(1),
  type: z.enum(["EXPORT", "CORRECTION", "ERASURE"]),
});

export async function submitDsar(studentId: string, type: "EXPORT" | "CORRECTION" | "ERASURE"): Promise<ActionResult<{ id: string }>> {
  try {
    const data = submitSchema.parse({ studentId, type });
    const actor = await requireUser();
    if (actor.role === "STUDENT") {
      const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
      if (!me?.linkedStudentId || me.linkedStudentId !== data.studentId) {
        throw new ForbiddenError("Students may submit DSARs only for themselves.");
      }
    } else if (actor.role !== "ADMIN" && actor.role !== "REGISTRAR") {
      throw new ForbiddenError("This action requires one of: ADMIN, REGISTRAR.");
    }

    const roles = actor.role === "STUDENT" ? ["STUDENT" as const] : (["ADMIN", "REGISTRAR"] as const);
    const result = await withAudit(
      { action: "dsar.submit", entityType: "DsarRequest", roles: [...roles] },
      async (tx) => {
        const row = await tx.dsarRequest.create({
          data: { studentId: data.studentId, requestedBy: actor.id, type: data.type, status: "PENDING" },
          select: { id: true },
        });
        return { entityId: row.id, value: { id: row.id } };
      },
    );
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function fulfillDsar(id: string): Promise<ActionResult<{ id: string; downloadUrl?: string }>> {
  try {
    const request = await prisma.dsarRequest.findUnique({ where: { id } });
    if (!request) throw new Error("DSAR request not found.");
    if (request.status !== "PENDING") throw new Error(`DSAR already ${request.status}.`);

    if (request.type === "EXPORT") {
      const bundle = await exportStudentData(request.studentId);
      const blob = await put(`dsar/${request.studentId}/${request.id}.json`, JSON.stringify(bundle, null, 2), {
        access: "public",
        contentType: "application/json",
      });
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      await withAudit(
        { action: "dsar.fulfill", entityType: "DsarRequest", roles: ["ADMIN"] },
        async (tx) => {
          await tx.dsarRequest.update({
            where: { id },
            data: { status: "FULFILLED", fulfilledAt: new Date(), fulfilledBy: (await requireUser()).id, downloadUrl: blob.url, expiresAt },
          });
          return { entityId: id, value: { id, downloadUrl: blob.url } };
        },
      );
      await notifyStudent(request.studentId, {
        type: "dsar.fulfilled",
        title: "Your data export is ready",
        body: "Your DSAR export is available for 7 days on the Privacy page.",
        linkUrl: "/privacy",
        email: true,
      }).catch(() => undefined);
      return { ok: true, data: { id, downloadUrl: blob.url } };
    }

    if (request.type === "CORRECTION") {
      // Route to the rectification queue: marker request for staff to work from.
      const actor = await requireUser();
      await withAudit(
        { action: "dsar.fulfill", entityType: "DsarRequest", roles: ["ADMIN"] },
        async (tx) => {
          await tx.rectificationRequest.create({
            data: { studentId: request.studentId, requestedBy: actor.id, changesJson: { _dsarId: id }, status: "PENDING" },
          });
          await tx.dsarRequest.update({
            where: { id },
            data: { status: "FULFILLED", fulfilledAt: new Date(), fulfilledBy: actor.id },
          });
          return { entityId: id, value: { id } };
        },
      );
      return { ok: true, data: { id } };
    }

    // ERASURE
    const blockers = await erasureBlockers(request.studentId);
    if (blockers.length > 0) {
      return { ok: false, error: { code: "ERASURE_BLOCKED", status: 409, message: `Erasure blocked: ${blockers.join(" ")}` } };
    }
    const erased = await hardDeleteNonCriticalStudent(request.studentId);
    if (!erased.ok) return erased;
    await withAudit(
      { action: "dsar.fulfill", entityType: "DsarRequest", roles: ["ADMIN"] },
      async (tx) => {
        await tx.dsarRequest.update({
          where: { id },
          data: { status: "FULFILLED", fulfilledAt: new Date(), fulfilledBy: (await requireUser()).id },
        });
        return { entityId: id, value: { id } };
      },
    );
    return { ok: true, data: { id } };
  } catch (err) {
    return fail(err);
  }
}
