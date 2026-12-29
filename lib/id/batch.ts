"use server";

import { zipSync } from "fflate";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { notify } from "@/lib/notifications/send";
import { studentSearchSchema } from "@/lib/sis/schemas";
import { idBlobPrefix } from "@/lib/blob/prefix";
import { assertNoHold } from "@/lib/holds/checks";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  return toActionError(err);
}

const MAX_BATCH = 500;

export async function createIdBatch(
  templateId: string,
  filterInput: unknown,
  termId?: string,
): Promise<ActionResult<{ batchId: string; totalCount: number }>> {
  try {
    const actor = await requireRole("ADMIN");
    const filter = studentSearchSchema.parse(filterInput ?? {});
    const template = await prisma.idTemplate.findUniqueOrThrow({ where: { id: templateId } });
    void template;
    const students = await prisma.student.findMany({
      where: {
        softDeleted: false,
        ...(filter.program ? { program: { contains: filter.program, mode: "insensitive" as const } } : {}),
        ...(filter.yearLevel ? { yearLevel: filter.yearLevel } : {}),
        ...(filter.status ? { status: filter.status } : {}),
        ...(filter.q
          ? {
              OR: [
                { studentId: { contains: filter.q, mode: "insensitive" as const } },
                { lrn: { contains: filter.q, mode: "insensitive" as const } },
                { firstName: { contains: filter.q, mode: "insensitive" as const } },
                { lastName: { contains: filter.q, mode: "insensitive" as const } },
              ],
            }
          : {}),
      },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      select: { id: true },
      take: MAX_BATCH + 1,
    });
    if (students.length > MAX_BATCH) {
      throw new Error(`Batch exceeds the ${MAX_BATCH}-student cap (browser memory limit for PSD parsing). Split the cohort.`);
    }
    if (students.length === 0) throw new Error("No students match the filter.");

    const result = await withAudit(
      { action: "id.batch.create", entityType: "IdBatch", roles: ["ADMIN"] },
      async (tx) => {
        const batch = await tx.idBatch.create({
          data: {
            templateId,
            termId: termId ?? null,
            filterJson: filter as never,
            status: "QUEUED",
            totalCount: students.length,
            createdById: actor.id,
          },
          select: { id: true },
        });
        await tx.idBatchItem.createMany({
          data: students.map((s) => ({ batchId: batch.id, studentId: s.id })),
        });
        return { entityId: batch.id, value: { batchId: batch.id, totalCount: students.length } };
      },
    );
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export type BatchWorkItem = {
  batchItemId: string;
  studentId: string;
  studentSnapshot: Record<string, unknown>;
  upload: { handleUploadUrl: string; clientPayload: string; pathnamePrefix: string };
};

/** Returns the next 5 PENDING items for client-side compositing. */
export async function processIdBatch(batchId: string): Promise<ActionResult<{ items: BatchWorkItem[]; done: boolean }>> {
  try {
    const actor = await requireRole("ADMIN", "REGISTRAR");
    const batch = await prisma.idBatch.findUniqueOrThrow({ where: { id: batchId } });
    if (batch.status === "CANCELLED" || batch.status === "COMPLETED" || batch.status === "PARTIAL") {
      return { ok: true, data: { items: [], done: true } };
    }
    const items = await prisma.idBatchItem.findMany({
      where: { batchId, status: "PENDING" },
      orderBy: { createdAt: "asc" },
      take: 5,
    });
    const students = await prisma.student.findMany({ where: { id: { in: items.map((i) => i.studentId) } } });
    const studentById = new Map(students.map((s) => [s.id, s]));
    if (items.length === 0) return { ok: true, data: { items: [], done: true } };
    if (batch.status === "QUEUED") {
      await prisma.idBatch.update({ where: { id: batchId }, data: { status: "PROCESSING" } });
    }
    return {
      ok: true,
      data: {
        done: false,
        items: items.map((item) => ({
          batchItemId: item.id,
          studentId: item.studentId,
          studentSnapshot: JSON.parse(JSON.stringify(studentById.get(item.studentId) ?? {})) as Record<string, unknown>,
          upload: {
            handleUploadUrl: "/api/blob/upload",
            clientPayload: JSON.stringify({ kind: "front", templateId: batch.templateId, studentId: item.studentId, batchId }),
            pathnamePrefix: idBlobPrefix(actor.id, batch.templateId, item.studentId),
          },
        })),
      },
    };
  } catch (err) {
    return fail(err);
  }
}

const finalizeItemSchema = z.object({
  batchItemId: z.string().min(1),
  frontPngBlobUrl: z.url(),
  backPngBlobUrl: z.url().optional(),
  snapshotBlobUrl: z.url().optional(),
});

function assertPrefix(url: string, actorId: string, templateId: string, studentId: string) {
  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(url).pathname);
  } catch {
    throw new Error("Invalid blob URL.");
  }
  if (!pathname.startsWith(`/${idBlobPrefix(actorId, templateId, studentId)}`)) {
    throw new ForbiddenError("Blob URL is outside the actor-scoped upload prefix.");
  }
}

export async function finalizeBatchItem(
  batchItemId: string,
  frontPngBlobUrl: string,
  backPngBlobUrl?: string,
  snapshotBlobUrl?: string,
): Promise<ActionResult<{ generatedId: string }>> {
  try {
    const data = finalizeItemSchema.parse({ batchItemId, frontPngBlobUrl, backPngBlobUrl, snapshotBlobUrl });
    const actor = await requireRole("ADMIN", "REGISTRAR");
    const item = await prisma.idBatchItem.findUniqueOrThrow({ where: { id: data.batchItemId } });
    if (item.status === "COMPLETED") throw new Error("Batch item already completed.");
    await assertNoHold(item.studentId, "id");
    const batch = await prisma.idBatch.findUniqueOrThrow({ where: { id: item.batchId } });
    const student = await prisma.student.findUniqueOrThrow({ where: { id: item.studentId } });
    assertPrefix(data.frontPngBlobUrl, actor.id, batch.templateId, item.studentId);
    if (data.backPngBlobUrl) assertPrefix(data.backPngBlobUrl, actor.id, batch.templateId, item.studentId);

    const template = await prisma.idTemplate.findUniqueOrThrow({ where: { id: batch.templateId } });
    const result = await withAudit(
      { action: "id.generate", entityType: "GeneratedId", roles: ["ADMIN", "REGISTRAR"] },
      async (tx) => {
        const generated = await tx.generatedId.create({
          data: {
            studentId: item.studentId,
            templateId: batch.templateId,
            termId: batch.termId,
            frontPngBlobUrl: data.frontPngBlobUrl,
            backPngBlobUrl: data.backPngBlobUrl ?? null,
            snapshotBlobUrl: data.snapshotBlobUrl ?? null,
            mappingSnapshotJson: template.layerMappingJson as never,
            studentSnapshotJson: {
              studentId: student.studentId,
              name: `${student.firstName} ${student.lastName}`,
              batchId: item.batchId,
            } as never,
            generatedById: actor.id,
          },
          select: { id: true },
        });
        await tx.idBatchItem.update({
          where: { id: item.id },
          data: { status: "COMPLETED", generatedId: generated.id },
        });
        const updatedBatch = await tx.idBatch.update({
          where: { id: item.batchId },
          data: { completedCount: { increment: 1 } },
          select: { totalCount: true, completedCount: true, failedCount: true },
        });
        const resolved = updatedBatch.completedCount + updatedBatch.failedCount;
        if (resolved >= updatedBatch.totalCount) {
          await tx.idBatch.update({
            where: { id: item.batchId },
            data: {
              status: updatedBatch.failedCount === 0 ? "COMPLETED" : "PARTIAL",
              completedAt: new Date(),
            },
          });
        }
        return { entityId: generated.id, value: { generatedId: generated.id } };
      },
    );

    const batchNow = await prisma.idBatch.findUnique({ where: { id: item.batchId }, select: { status: true, createdById: true } });
    if (batchNow && (batchNow.status === "COMPLETED" || batchNow.status === "PARTIAL")) {
      await notify({
        recipientId: batchNow.createdById,
        type: "id.batch.completed",
        title: `ID batch ${batchNow.status.toLowerCase()}`,
        body: `Batch ${item.batchId} finished with status ${batchNow.status}.`,
        linkUrl: `/admin/ids/batches/${item.batchId}`,
        email: true,
      }).catch(() => undefined);
    }
    return { ok: true, data: result };
  } catch (err) {
    // Mark the item FAILED so batch counters stay truthful.
    try {
      const item = await prisma.idBatchItem.findUnique({ where: { id: batchItemId } });
      if (item && item.status === "PENDING") {
        await prisma.$transaction(async (tx) => {
          await tx.idBatchItem.update({
            where: { id: batchItemId },
            data: { status: "FAILED", error: err instanceof Error ? err.message : String(err) },
          });
          const batch = await tx.idBatch.update({
            where: { id: item.batchId },
            data: { failedCount: { increment: 1 } },
            select: { totalCount: true, completedCount: true, failedCount: true },
          });
          if (batch.completedCount + batch.failedCount >= batch.totalCount) {
            await tx.idBatch.update({
              where: { id: item.batchId },
              data: { status: batch.completedCount > 0 || batch.failedCount > 0 ? "PARTIAL" : "FAILED", completedAt: new Date() },
            });
          }
        });
      }
    } catch {
      /* best effort */
    }
    return fail(err);
  }
}

export async function cancelIdBatch(batchId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const before = await prisma.idBatch.findUnique({ where: { id: batchId } });
    if (!before) throw new Error("Batch not found.");
    await withAudit(
      { action: "id.batch.cancel", entityType: "IdBatch", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.idBatch.update({ where: { id: batchId }, data: { status: "CANCELLED" } });
        return { entityId: batchId, value: { id: batchId } };
      },
    );
    return { ok: true, data: { id: batchId } };
  } catch (err) {
    return fail(err);
  }
}

export async function getIdBatch(batchId: string): Promise<ActionResult<Record<string, unknown>>> {
  try {
    await requireRole("ADMIN", "REGISTRAR");
    const batch = await prisma.idBatch.findUnique({
      where: { id: batchId },
      include: { items: { orderBy: { createdAt: "asc" } } },
    });
    if (!batch) throw new Error("Batch not found.");
    const students = await prisma.student.findMany({
      where: { id: { in: batch.items.map((i) => i.studentId) } },
      select: { id: true, studentId: true, firstName: true, lastName: true },
    });
    const byId = new Map(students.map((s) => [s.id, s]));
    const merged = {
      ...batch,
      items: batch.items.map((i) => ({ ...i, student: byId.get(i.studentId) ?? null })),
    };
    return { ok: true, data: JSON.parse(JSON.stringify(merged)) as Record<string, unknown> };
  } catch (err) {
    return fail(err);
  }
}

/** ZIP of completed items' front/back PNGs (base64 payload for client download). Cap 200 items. */
export async function downloadBatchZip(batchId: string): Promise<ActionResult<{ filename: string; base64: string; count: number }>> {
  try {
    await requireRole("ADMIN", "REGISTRAR");
    const items = await prisma.idBatchItem.findMany({
      where: { batchId, status: "COMPLETED" },
      take: 200,
    });
    const students = await prisma.student.findMany({
      where: { id: { in: items.map((i) => i.studentId) } },
      select: { id: true, studentId: true },
    });
    const studentNoById = new Map(students.map((s) => [s.id, s.studentId]));
    const files: Record<string, Uint8Array> = {};
    for (const item of items) {
      const generated = item.generatedId
        ? await prisma.generatedId.findUnique({ where: { id: item.generatedId }, select: { frontPngBlobUrl: true, backPngBlobUrl: true } })
        : null;
      if (!generated) continue;
      const front = await fetch(generated.frontPngBlobUrl).then((r) => r.arrayBuffer()).catch(() => null);
      const studentNo = studentNoById.get(item.studentId) ?? item.studentId;
      if (front) files[`${studentNo}-front.png`] = new Uint8Array(front);
      if (generated.backPngBlobUrl) {
        const back = await fetch(generated.backPngBlobUrl).then((r) => r.arrayBuffer()).catch(() => null);
        if (back) files[`${studentNo}-back.png`] = new Uint8Array(back);
      }
    }
    const zipped = zipSync(files, { level: 0 });
    return {
      ok: true,
      data: {
        filename: `id-batch-${batchId}.zip`,
        base64: Buffer.from(zipped).toString("base64"),
        count: Object.keys(files).length,
      },
    };
  } catch (err) {
    return fail(err);
  }
}
