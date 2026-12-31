"use server";

import { z } from "zod";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import type { Role } from "@/generated/prisma/client";
import { idBlobPrefix } from "@/lib/blob/prefix";
import { notifyStudent } from "@/lib/notifications/send";
import { assertNoHold } from "@/lib/holds/checks";
import { ID_GENERATOR_ROLES } from "@/lib/id/generator-access";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

class DuplicateGeneratedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DuplicateGeneratedError";
  }
}

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof DuplicateGeneratedError) {
    return { ok: false, error: { code: "DUPLICATE_GENERATED_ID", status: 409, message: err.message } };
  }
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  return toActionError(err);
}

/** Official ID generation/issuance is restricted to ICT accounts only. */
async function assertCanGenerateFor(role: Role): Promise<void> {
  if (!ID_GENERATOR_ROLES.includes(role)) {
    throw new ForbiddenError("ID generation is restricted to ICT accounts (ICT_ADMIN, ICT_SENIOR, SENIOR_ADMIN).");
  }
}

/** Reading generated ID records: ICT + ADMIN/REGISTRAR staff, or a Student reading their own. */
async function assertCanReadGeneratedIds(actorId: string, role: Role, studentId: string): Promise<void> {
  if (role === "ADMIN" || role === "REGISTRAR" || ID_GENERATOR_ROLES.includes(role)) return;
  const me = await prisma.user.findUnique({ where: { id: actorId }, select: { linkedStudentId: true } });
  if (!me?.linkedStudentId || me.linkedStudentId !== studentId) {
    throw new ForbiddenError("Students may view generated IDs only for themselves.");
  }
}

function assertBlobOwnership(url: string, actorId: string, templateId: string, studentId: string) {
  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(url).pathname);
  } catch {
    throw new Error("Invalid blob URL.");
  }
  const prefix = `/${idBlobPrefix(actorId, templateId, studentId)}`;
  if (!pathname.startsWith(prefix)) {
    throw new ForbiddenError("Blob URL does not belong to this actor/student/template upload scope.");
  }
}

const createUploadUrlSchema = z.object({
  kind: z.enum(["front", "back", "snapshot"]),
  templateId: z.string().min(1),
  studentId: z.string().min(1),
  generatedId: z.string().optional(),
});

export type CreateIdUploadUrlInput = z.infer<typeof createUploadUrlSchema>;

/**
 * Step (a) of the two-step generate flow: validates permission and returns the
 * client-upload endpoint + payload. The actual token is minted by
 * app/api/blob/upload/route.ts (handleUpload), which re-validates the payload
 * server-side and constrains the pathname to the actor prefix.
 */
export async function createIdUploadUrl(
  input: CreateIdUploadUrlInput,
): Promise<ActionResult<{ handleUploadUrl: string; clientPayload: string; pathnamePrefix: string }>> {
  try {
    const parsed = createUploadUrlSchema.parse(input);
    const actor = await requireUser();
    await assertCanGenerateFor(actor.role);
    await assertNoHold(parsed.studentId, "id");
    await prisma.idTemplate.findUniqueOrThrow({ where: { id: parsed.templateId } });
    await prisma.student.findUniqueOrThrow({ where: { id: parsed.studentId } });
    return {
      ok: true,
      data: {
        handleUploadUrl: "/api/blob/upload",
        clientPayload: JSON.stringify(parsed),
        pathnamePrefix: idBlobPrefix(actor.id, parsed.templateId, parsed.studentId),
      },
    };
  } catch (err) {
    return fail(err);
  }
}

/** Convenience for the generator's front+back uploads. */
export async function createGeneratedIdUpload(
  templateId: string,
  studentId: string,
): Promise<ActionResult<{ handleUploadUrl: string; clientPayload: string; pathnamePrefix: string }>> {
  return createIdUploadUrl({ kind: "front", templateId, studentId });
}

const finalizeSchema = z.object({
  templateId: z.string().min(1),
  studentId: z.string().min(1),
  termId: z.string().optional(),
  frontPngBlobUrl: z.url(),
  backPngBlobUrl: z.url().optional(),
  snapshotBlobUrl: z.url().optional(),
  mappingSnapshotJson: z.unknown(),
  studentSnapshotJson: z.unknown(),
  regenerate: z.boolean().default(false),
});

/** Step (b): validate ownership + 24h rule, write GeneratedId + audit atomically. */
export async function finalizeGeneratedId(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    const data = finalizeSchema.parse(input);
    const actor = await requireUser();
    await assertCanGenerateFor(actor.role);
    await assertNoHold(data.studentId, "id");
    assertBlobOwnership(data.frontPngBlobUrl, actor.id, data.templateId, data.studentId);
    if (data.backPngBlobUrl) assertBlobOwnership(data.backPngBlobUrl, actor.id, data.templateId, data.studentId);
    if (data.snapshotBlobUrl) assertBlobOwnership(data.snapshotBlobUrl, actor.id, data.templateId, data.studentId);

    const allRoles: Role[] = [...ID_GENERATOR_ROLES];
    const result = await withAudit(
      { action: "id.generate", entityType: "GeneratedId", roles: allRoles },
      async (tx) => {
        const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const recent = await tx.generatedId.findFirst({
          where: { studentId: data.studentId, templateId: data.templateId, revokedAt: null, createdAt: { gt: since24h } },
          select: { id: true },
        });
        if (recent && !data.regenerate) {
          throw new DuplicateGeneratedError(
            "An ID was generated for this student+template within the last 24 hours. Pass regenerate: true to force.",
          );
        }
        const row = await tx.generatedId.create({
          data: {
            studentId: data.studentId,
            templateId: data.templateId,
            termId: data.termId ?? null,
            frontPngBlobUrl: data.frontPngBlobUrl,
            backPngBlobUrl: data.backPngBlobUrl ?? null,
            snapshotBlobUrl: data.snapshotBlobUrl ?? null,
            mappingSnapshotJson: data.mappingSnapshotJson as never,
            studentSnapshotJson: data.studentSnapshotJson as never,
            generatedById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: row.id, value: { id: row.id } };
      },
    );
    revalidateTag("dashboard-stats", "max");
    revalidateTag("obe-attainment", "max");
    await notifyStudent(data.studentId, {
      type: "id.generated",
      title: "Your school ID is ready",
      body: "A new ID card was generated for your record.",
      linkUrl: `/students/${data.studentId}?tab=ids`,
      email: true,
    }).catch(() => undefined);
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function attachSnapshot(
  generatedId: string,
  snapshotBlobUrl: string,
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const row = await prisma.generatedId.findUniqueOrThrow({ where: { id: generatedId } });
    await assertCanGenerateFor(actor.role);
    assertBlobOwnership(snapshotBlobUrl, actor.id, row.templateId, row.studentId);
    const allRoles: Role[] = [...ID_GENERATOR_ROLES];
    await withAudit(
      {
        action: "id.snapshot.attach",
        entityType: "GeneratedId",
        roles: allRoles,
        loadBefore: async () => ({ snapshotBlobUrl: row.snapshotBlobUrl }),
      },
      async (tx) => {
        await tx.generatedId.update({ where: { id: generatedId }, data: { snapshotBlobUrl } });
        return { entityId: generatedId, value: { id: generatedId } };
      },
    );
    return { ok: true, data: { id: generatedId } };
  } catch (err) {
    return fail(err);
  }
}

export async function revokeGeneratedId(generatedId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const before = await prisma.generatedId.findUnique({ where: { id: generatedId } });
    if (!before) throw new Error("Generated ID not found.");
    await withAudit(
      { action: "id.revoke", entityType: "GeneratedId", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.generatedId.update({ where: { id: generatedId }, data: { revokedAt: new Date() } });
        return { entityId: generatedId, value: { id: generatedId } };
      },
    );
    return { ok: true, data: { id: generatedId } };
  } catch (err) {
    return fail(err);
  }
}

export async function getStudentGeneratedIds(
  studentId: string,
): Promise<ActionResult<Record<string, unknown>[]>> {
  try {
    const actor = await requireUser();
    await assertCanReadGeneratedIds(actor.id, actor.role, studentId);
    const rows = await prisma.generatedId.findMany({
      where: {
        studentId,
        ...(actor.role === "STUDENT" ? { revokedAt: null } : {}),
      },
      orderBy: { createdAt: "desc" },
      include: { template: { select: { name: true, isDefault: true } } },
    });
    return { ok: true, data: JSON.parse(JSON.stringify(rows)) as Record<string, unknown>[] };
  } catch (err) {
    return { ok: false, error: toActionError(err).error };
  }
}
