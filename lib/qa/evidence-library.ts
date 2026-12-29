"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { EVIDENCE_MIME } from "@/lib/qa/schemas";
import { assertProgramAccessForCurrentUser } from "@/lib/qa/assignments";
import { storeFile } from "@/lib/admissions/storage";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  return toActionError(err);
}

const uploadSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().optional(),
  category: z.enum(["POLICY", "REPORT", "MINUTES", "CERTIFICATE", "PHOTO", "DATA"]),
  tags: z.array(z.string()).default([]),
});

export async function uploadLibraryItem(
  input: unknown,
  file: { name: string; type: string; size: number; bytes: number[] },
): Promise<ActionResult<{ id: string; blobUrl: string }>> {
  try {
    const data = uploadSchema.parse(input);
    const mime = z.enum(EVIDENCE_MIME).parse(file.type);
    if (file.size > 50 * 1024 * 1024) {
      return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: "File exceeds 50 MB." } };
    }
    const blobUrl = await storeFile(
      `evidence-library/${data.category}/${Date.now()}-${file.name.replace(/[^\w.\- ]/g, "_")}`,
      new Uint8Array(file.bytes), mime,
    );
    const row = await withAudit(
      { action: "evidence.library.upload", entityType: "EvidenceLibraryItem", roles: ["ADMIN", "QUALITY_ASSURANCE_OFFICER"] },
      async (tx, actor) => {
        const created = await tx.evidenceLibraryItem.create({
          data: {
            title: data.title, description: data.description ?? null,
            blobUrl, blobKey: blobUrl, mimeType: mime, sizeBytes: file.size,
            category: data.category, tagsJson: data.tags as never, uploadedById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: { id: row.id, blobUrl } };
  } catch (err) { return fail(err); }
}

const TARGETS = ["ACCREDITATION_REQUIREMENT", "PROGRAM_REVIEW", "CURRICULUM_REVISION", "CI_CYCLE", "STUDENT_DOCUMENT", "FACULTY_DOCUMENT"] as const;

async function assertTargetAccess(targetType: string, targetId: string): Promise<void> {
  if (targetType === "ACCREDITATION_REQUIREMENT") {
    const cr = await prisma.accreditationCycleRequirement.findUnique({
      where: { id: targetId },
      include: { cycle: { select: { program: true } } },
    }).catch(() => null);
    if (cr?.cycle.program) await assertProgramAccessForCurrentUser(cr.cycle.program);
    return;
  }
  if (targetType === "PROGRAM_REVIEW") {
    const r = await prisma.programReview.findUnique({ where: { id: targetId }, select: { program: true } }).catch(() => null);
    if (r) await assertProgramAccessForCurrentUser(r.program);
    return;
  }
  if (targetType === "CURRICULUM_REVISION") {
    const r = await prisma.curriculumRevision.findUnique({ where: { id: targetId }, select: { program: true } }).catch(() => null);
    if (r) await assertProgramAccessForCurrentUser(r.program);
    return;
  }
  if (targetType === "CI_CYCLE") {
    const r = await prisma.continuousImprovementCycle.findUnique({ where: { id: targetId }, select: { program: true } }).catch(() => null);
    if (r) await assertProgramAccessForCurrentUser(r.program);
  }
}

export async function linkEvidence(libraryItemId: string, targetType: string, targetId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({
      targetType: z.enum(TARGETS),
      targetId: z.string().min(1),
    }).parse({ targetType, targetId });
    await assertTargetAccess(parsed.targetType, parsed.targetId);
    const row = await withAudit(
      { action: "evidence.link.create", entityType: "EvidenceLink", roles: ["ADMIN", "QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR"] },
      async (tx, actor) => {
        const created = await tx.evidenceLink.create({
          data: { libraryItemId, targetType: parsed.targetType, targetId: parsed.targetId, linkedById: actor.id },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function unlinkEvidence(linkId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(1, "A reason is required.") }).parse({ reason });
    const row = await withAudit(
      { action: "evidence.link.delete", entityType: "EvidenceLink", roles: ["ADMIN", "QUALITY_ASSURANCE_OFFICER"] },
      async (tx, actor) => {
        await tx.evidenceLink.delete({ where: { id: linkId } });
        void actor;
        void parsed;
        return { entityId: linkId, value: { id: linkId } };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function searchLibrary(input: { q?: string; category?: string; tags?: string[]; page?: number; pageSize?: number }): Promise<ActionResult<{ rows: Record<string, unknown>[]; total: number }>> {
  try {
    await requireRole("ADMIN", "QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "INSTITUTIONAL_RESEARCHER", "REGISTRAR");
    const parsed = z.object({
      q: z.string().optional(), category: z.string().optional(),
      tags: z.array(z.string()).optional(),
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(25),
    }).parse(input ?? {});
    const rows = await prisma.evidenceLibraryItem.findMany({
      where: {
        isArchived: false,
        ...(parsed.category ? { category: parsed.category } : {}),
        ...(parsed.q ? { OR: [{ title: { contains: parsed.q, mode: "insensitive" as const } }, { description: { contains: parsed.q, mode: "insensitive" as const } }] } : {}),
      },
      orderBy: { uploadedAt: "desc" },
      skip: (parsed.page - 1) * parsed.pageSize,
      take: parsed.pageSize,
      include: { links: true },
    });
    const total = await prisma.evidenceLibraryItem.count({ where: { isArchived: false } });
    const filtered = parsed.tags?.length
      ? rows.filter((r) => {
          const tags = (r.tagsJson as string[] | null) ?? [];
          return parsed.tags!.every((t) => tags.includes(t));
        })
      : rows;
    return { ok: true, data: { rows: JSON.parse(JSON.stringify(filtered)) as Record<string, unknown>[], total } };
  } catch (err) { return fail(err); }
}

export async function getLibraryItem(id: string): Promise<ActionResult<Record<string, unknown>>> {
  try {
    await requireRole("ADMIN", "QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "INSTITUTIONAL_RESEARCHER", "REGISTRAR");
    const item = await prisma.evidenceLibraryItem.findUniqueOrThrow({ where: { id }, include: { links: true } });
    return { ok: true, data: JSON.parse(JSON.stringify(item)) as Record<string, unknown> };
  } catch (err) { return fail(err); }
}
