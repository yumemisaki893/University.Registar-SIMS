"use server";

import { createHash } from "node:crypto";
import { z } from "zod";
import { del, put } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import type { LayerMapping } from "@/lib/id/types";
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

const MAX_PSD_BYTES = 50 * 1024 * 1024;

const layerMappingSchema = z.object({
  STUDENT_NAME: z.object({ layerName: z.string().min(1), fontOverride: z.string().optional() }).optional(),
  STUDENT_ID: z.object({ layerName: z.string().min(1), fontOverride: z.string().optional() }).optional(),
  LRN: z.object({ layerName: z.string().min(1), fontOverride: z.string().optional() }).optional(),
  PROGRAM: z.object({ layerName: z.string().min(1), fontOverride: z.string().optional() }).optional(),
  YEAR_LEVEL: z.object({ layerName: z.string().min(1), fontOverride: z.string().optional() }).optional(),
  PHOTO: z.object({ layerName: z.string().min(1) }).optional(),
  QR_CODE: z.object({ layerName: z.string().min(1) }).optional(),
  SIGNATURE: z.object({ layerName: z.string().min(1) }).optional(),
  ISSUE_DATE: z.object({ layerName: z.string().min(1), fontOverride: z.string().optional() }).optional(),
  VALID_UNTIL: z.object({ layerName: z.string().min(1), fontOverride: z.string().optional() }).optional(),
});

const uploadMetaSchema = z.object({
  name: z.string().trim().min(1),
  description: z.string().trim().optional(),
  layoutMode: z.enum(["CARD_ONLY", "MOCKUP"]).default("CARD_ONLY"),
  cardMaskLayerName: z.string().trim().optional(),
  frontLayerCount: z.coerce.number().int().min(0).default(0),
  backLayerCount: z.coerce.number().int().min(0).default(0),
});

export async function uploadPsdTemplate(
  file: File,
  metaInput: unknown,
): Promise<ActionResult<{ templateId: string; psdParsedCacheKey: string }>> {
  try {
    const actor = await requireRole("ADMIN");
    const meta = uploadMetaSchema.parse(metaInput);
    const isPsd =
      file.type === "image/vnd.adobe.photoshop" ||
      file.type === "application/octet-stream" ||
      /\.psd$/i.test(file.name);
    // Browsers often report empty/octet-stream for .psd — extension is the fallback signal.
    if (!isPsd) throw new Error("Only .psd template files are accepted.");
    if (file.size > MAX_PSD_BYTES) {
      throw new Error(`PSD is ${(file.size / 1024 / 1024).toFixed(1)} MB — maximum is 50 MB.`);
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const hash = createHash("sha256").update(buffer).digest("hex");
    const blobKey = `templates/${actor.id}/${hash}.psd`;
    const blob = await put(blobKey, buffer, { access: "public", contentType: "image/vnd.adobe.photoshop" });

    const result = await withAudit(
      { action: "template.upload", entityType: "IdTemplate", roles: ["ADMIN"] },
      async (tx) => {
        const row = await tx.idTemplate.create({
          data: {
            name: meta.name,
            description: meta.description ?? null,
            psdBlobUrl: blob.url,
            psdBlobKey: blob.pathname,
            psdSizeBytes: file.size,
            psdParsedCacheKey: hash,
            layoutMode: meta.layoutMode,
            cardMaskLayerName: meta.cardMaskLayerName ?? null,
            layerMappingJson: {} as Prisma.InputJsonValue,
            frontLayerCount: meta.frontLayerCount,
            backLayerCount: meta.backLayerCount,
            createdById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: row.id, value: { templateId: row.id, psdParsedCacheKey: hash } };
      },
    );
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function updateTemplateMapping(
  templateId: string,
  mappingInput: unknown,
  layoutMode: "CARD_ONLY" | "MOCKUP",
  cardMaskLayerName: string | undefined,
  parsedLayerNames: string[],
): Promise<ActionResult<{ id: string }>> {
  try {
    const mapping = layerMappingSchema.parse(mappingInput) as LayerMapping;
    const names = new Set(parsedLayerNames);
    for (const entry of Object.values(mapping)) {
      if (entry && !names.has(entry.layerName)) {
        throw new Error(`Mapped layer "${entry.layerName}" was not found in the parsed PSD. Re-parse and re-map.`);
      }
    }
    if (layoutMode === "MOCKUP" && cardMaskLayerName && !names.has(cardMaskLayerName)) {
      throw new Error(`Mask layer "${cardMaskLayerName}" was not found in the parsed PSD.`);
    }
    const before = await prisma.idTemplate.findUnique({ where: { id: templateId } });
    if (!before) throw new Error("Template not found.");
    await withAudit(
      {
        action: "template.map",
        entityType: "IdTemplate",
        roles: ["ADMIN"],
        loadBefore: async () => ({ mapping: before.layerMappingJson, layoutMode: before.layoutMode, cardMaskLayerName: before.cardMaskLayerName }),
      },
      async (tx) => {
        await tx.idTemplate.update({
          where: { id: templateId },
          data: {
            layerMappingJson: mapping as Prisma.InputJsonValue,
            layoutMode,
            cardMaskLayerName: layoutMode === "MOCKUP" ? (cardMaskLayerName ?? null) : null,
          },
        });
        return { entityId: templateId, value: { id: templateId } };
      },
    );
    return { ok: true, data: { id: templateId } };
  } catch (err) {
    return fail(err);
  }
}

export async function setDefaultTemplate(templateId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const before = await prisma.idTemplate.findFirst({ where: { isDefault: true }, select: { id: true } });
    await withAudit(
      { action: "template.default.set", entityType: "IdTemplate", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.idTemplate.updateMany({ where: { isDefault: true }, data: { isDefault: false } });
        await tx.idTemplate.update({ where: { id: templateId }, data: { isDefault: true, isActive: true } });
        return { entityId: templateId, value: { id: templateId } };
      },
    );
    return { ok: true, data: { id: templateId } };
  } catch (err) {
    return fail(err);
  }
}

export async function deactivateTemplate(templateId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const before = await prisma.idTemplate.findUnique({ where: { id: templateId } });
    if (!before) throw new Error("Template not found.");
    if (before.isDefault) throw new Error("The default template cannot be deactivated. Set another default first.");
    await withAudit(
      { action: "template.deactivate", entityType: "IdTemplate", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.idTemplate.update({ where: { id: templateId }, data: { isActive: false } });
        return { entityId: templateId, value: { id: templateId } };
      },
    );
    return { ok: true, data: { id: templateId } };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteTemplate(templateId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const before = await prisma.idTemplate.findUnique({ where: { id: templateId } });
    if (!before) throw new Error("Template not found.");
    const referenced = await prisma.generatedId.count({ where: { templateId } });
    if (referenced > 0) {
      throw new Error(`Template is referenced by ${referenced} generated ID(s) and cannot be deleted. Deactivate it instead.`);
    }
    await withAudit(
      { action: "template.delete", entityType: "IdTemplate", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.idTemplate.delete({ where: { id: templateId } });
        return { entityId: templateId, value: { id: templateId } };
      },
    );
    try {
      await del(before.psdBlobUrl);
    } catch {
      /* blob cleanup best-effort; row is gone */
    }
    return { ok: true, data: { id: templateId } };
  } catch (err) {
    return fail(err);
  }
}

export async function saveTemplateThumbnail(
  templateId: string,
  dataUrl: string,
): Promise<ActionResult<{ previewThumbUrl: string }>> {
  try {
    if (!/^data:image\/png;base64,/.test(dataUrl)) throw new Error("Thumbnail must be a PNG data URL.");
    const base64 = dataUrl.replace(/^data:image\/png;base64,/, "");
    const bytes = Buffer.from(base64, "base64");
    if (bytes.length > 2 * 1024 * 1024) throw new Error("Thumbnail exceeds 2 MB.");
    const before = await prisma.idTemplate.findUnique({ where: { id: templateId }, select: { previewThumbUrl: true } });
    if (!before) throw new Error("Template not found.");
    const blob = await put(`templates/${templateId}/thumb-${Date.now()}.png`, bytes, { access: "public", contentType: "image/png" });
    await withAudit(
      { action: "template.thumbnail", entityType: "IdTemplate", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.idTemplate.update({ where: { id: templateId }, data: { previewThumbUrl: blob.url } });
        return { entityId: templateId, value: { previewThumbUrl: blob.url } };
      },
    );
    return { ok: true, data: { previewThumbUrl: blob.url } };
  } catch (err) {
    return fail(err);
  }
}

export async function getTemplates(): Promise<ActionResult<Record<string, unknown>[]>> {
  try {
    const actor = await requireUser();
    const rows = await prisma.idTemplate.findMany({
      where: actor.role === "STUDENT" ? { isActive: true, isDefault: true } : { isActive: true },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });
    return { ok: true, data: JSON.parse(JSON.stringify(rows)) as Record<string, unknown>[] };
  } catch (err) {
    return fail(err);
  }
}

export async function getTemplate(id: string): Promise<ActionResult<Record<string, unknown>>> {
  try {
    await requireUser();
    const row = await prisma.idTemplate.findUnique({ where: { id } });
    if (!row) throw new Error("Template not found.");
    return { ok: true, data: JSON.parse(JSON.stringify(row)) as Record<string, unknown> };
  } catch (err) {
    return fail(err);
  }
}
