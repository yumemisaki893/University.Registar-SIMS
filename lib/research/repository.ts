"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { ForbiddenError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { repositoryItemSchema } from "@/lib/research/schemas";
import { coded, fail, sanitizeRichText, type ActionResult } from "@/lib/research/shared";
import { nextSequence, pad5 } from "@/lib/continuing/shared";
import { notify } from "@/lib/notifications/send";
import { logReadAccess } from "@/lib/governance/read-log";
import { revalidateTag } from "next/cache";

const LIBRARIAN_ROLES = ["REPOSITORY_LIBRARIAN", "ADMIN"] as const;

function assertLibrarian(actor: { role: string }) {
  if (!(LIBRARIAN_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("REPOSITORY_LIBRARIAN or ADMIN required.");
}

export async function submitRepositoryItem(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = repositoryItemSchema.parse(input);
    const actor = await requireUser();
    const abstract = data.abstract ? sanitizeRichText(data.abstract) : null;
    const row = await withAudit(
      { action: "repository.item.submit", entityType: "RepositoryItem", roles: ["REPOSITORY_LIBRARIAN", "ADMIN", "RESEARCH_DIRECTOR", "FACULTY", "STUDENT", "REGISTRAR"] },
      async (tx) => {
        const year = new Date().getFullYear();
        const seq = await nextSequence(tx, `repository-${year}`);
        const created = await tx.repositoryItem.create({
          data: {
            itemType: data.itemType, title: data.title, abstract,
            language: data.language, keywordsJson: data.keywordsJson as never,
            authorsJson: data.authorsJson as never,
            publisher: data.publisher ?? null, publicationDate: data.publicationDate,
            journalName: data.journalName ?? null, volume: data.volume ?? null, issue: data.issue ?? null,
            pages: data.pages ?? null, issnOrIsbn: data.issnOrIsbn ?? null,
            licenseJson: (data.licenseJson ?? null) as never,
            resourceType: data.resourceType ?? null,
            fileBlobUrl: data.fileBlobUrl, fileFormat: data.fileFormat, fileSizeBytes: data.fileSizeBytes,
            accessType: data.accessType, embargoUntil: data.embargoUntil ?? null,
            rightsStatement: data.rightsStatement ?? null,
            fundingReferenceJson: (data.fundingReferenceJson ?? null) as never,
            projectId: data.projectId ?? null,
            degreeType: data.degreeType ?? null, thesisId: data.thesisId ?? null,
            submittedById: actor.id, submittedByType: actor.role,
            handleUrl: `urn:repository-${year}-${pad5(seq)}`,
          },
          select: { id: true },
        });
        await tx.repositoryFile.create({
          data: {
            itemId: created.id, label: "Primary file", blobUrl: data.fileBlobUrl, blobKey: data.fileBlobUrl,
            mimeType: data.fileFormat === "PDF" ? "application/pdf" : "application/octet-stream",
            sizeBytes: data.fileSizeBytes, isPrimary: true,
            accessType: data.accessType, embargoUntil: data.embargoUntil ?? null,
          },
        }).catch(() => undefined);
        return { entityId: created.id, value: created };
      },
    );
    const librarians = await prisma.user.findMany({ where: { role: { in: ["REPOSITORY_LIBRARIAN", "ADMIN"] } }, select: { id: true } }).catch(() => []);
    for (const l of librarians) {
      await notify({ recipientId: l.id, type: "research.repository.pending.review", title: "Repository submission pending review", body: data.title, linkUrl: `/repository/items/${row.id}` }).catch(() => undefined);
    }
    revalidateTag("repository-stats", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

async function notifySubmitter(itemId: string, type: string, title: string, body: string): Promise<void> {
  const item = await prisma.repositoryItem.findUnique({ where: { id: itemId }, select: { submittedById: true } }).catch(() => null);
  if (item?.submittedById) await notify({ recipientId: item.submittedById, type, title, body, linkUrl: `/repository/items/${itemId}` }).catch(() => undefined);
}

export async function reviewRepositoryItem(itemId: string, input: { status: string; reviewerNotes?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ status: z.enum(["UNDER_REVIEW", "APPROVED", "REJECTED"]), reviewerNotes: z.string().trim().optional() }).parse(input);
    const actor = await requireUser();
    assertLibrarian(actor);
    const row = await withAudit(
      { action: "repository.item.review", entityType: "RepositoryItem", roles: [...LIBRARIAN_ROLES] },
      async (tx) => {
        const updated = await tx.repositoryItem.update({
          where: { id: itemId },
          data: { status: parsed.status, reviewedById: actor.id, reviewedAt: new Date(), reviewerNotes: parsed.reviewerNotes ?? null },
          select: { id: true },
        });
        return { entityId: itemId, value: updated };
      },
    );
    await notifySubmitter(itemId, "research.repository.pending.review", "Repository item reviewed", `Status: ${parsed.status.replace(/_/g, " ")}`);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function publishRepositoryItem(itemId: string): Promise<ActionResult<{ id: string; oaiIdentifier: string }>> {
  try {
    const actor = await requireUser();
    assertLibrarian(actor);
    const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
    const domain = (() => { try { return new URL(base).hostname; } catch { return "repository.ua.edu.ph"; } })();
    const oaiIdentifier = `oai:${domain}:${itemId}`;
    const row = await withAudit(
      { action: "repository.item.publish", entityType: "RepositoryItem", roles: [...LIBRARIAN_ROLES] },
      async (tx) => {
        const item = await tx.repositoryItem.findUniqueOrThrow({ where: { id: itemId } });
        if (!["APPROVED", "PENDING_REVIEW", "UNDER_REVIEW"].includes(item.status)) throw coded("INVALID_STATUS", 409, `Item is ${item.status}.`);
        const updated = await tx.repositoryItem.update({
          where: { id: itemId },
          data: { status: "PUBLISHED", publishedAt: new Date(), oaiIdentifier: item.oaiIdentifier ?? oaiIdentifier },
          select: { id: true, oaiIdentifier: true },
        });
        // Phase 13 link: a published thesis-linked item with a DOI satisfies the
        // graduate publication requirement hook (Publication.doi populated when known).
        if (item.thesisId && item.doi) {
          await tx.publication.updateMany({
            where: { graduateStudent: { theses: { some: { id: item.thesisId } } } },
            data: { doi: item.doi },
          }).catch(() => undefined);
        }
        return { entityId: itemId, value: { id: updated.id, oaiIdentifier: updated.oaiIdentifier ?? oaiIdentifier } };
      },
    );
    await notifySubmitter(itemId, "research.repository.published", "Repository item published", "Your item is now harvested via OAI-PMH.");
    revalidateTag("repository-stats", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function withdrawRepositoryItem(itemId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(5) }).parse({ reason });
    const actor = await requireUser();
    assertLibrarian(actor);
    const row = await withAudit(
      { action: "repository.item.withdraw", entityType: "RepositoryItem", roles: [...LIBRARIAN_ROLES], contextJson: { reason: parsed.reason } },
      async (tx) => {
        const updated = await tx.repositoryItem.update({ where: { id: itemId }, data: { status: "WITHDRAWN", reviewerNotes: parsed.reason }, select: { id: true } });
        return { entityId: itemId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateRepositoryMetadata(itemId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = repositoryItemSchema.partial().parse(input);
    const actor = await requireUser();
    const item = await prisma.repositoryItem.findUniqueOrThrow({ where: { id: itemId } });
    const isSubmitter = item.submittedById === actor.id;
    if (!isSubmitter && !(LIBRARIAN_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("Only the submitter or REPOSITORY_LIBRARIAN may edit metadata.");
    const row = await withAudit(
      { action: "repository.item.metadata.update", entityType: "RepositoryItem", roles: ["REPOSITORY_LIBRARIAN", "ADMIN", "FACULTY", "STUDENT", "REGISTRAR"] },
      async (tx) => {
        const updated = await tx.repositoryItem.update({
          where: { id: itemId },
          data: {
            ...(data.title !== undefined ? { title: data.title } : {}),
            ...(data.abstract !== undefined ? { abstract: data.abstract ? sanitizeRichText(data.abstract) : null } : {}),
            ...(data.keywordsJson !== undefined ? { keywordsJson: data.keywordsJson as never } : {}),
            ...(data.licenseJson !== undefined ? { licenseJson: data.licenseJson as never } : {}),
          },
          select: { id: true },
        });
        return { entityId: itemId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordCitation(itemId: string, input: { source: string; count: number }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ source: z.string().trim().min(1), count: z.coerce.number().int().min(1) }).parse(input);
    const actor = await requireUser();
    assertLibrarian(actor);
    const row = await withAudit(
      { action: "repository.citation.record", entityType: "RepositoryItem", roles: [...LIBRARIAN_ROLES], contextJson: { source: parsed.source, count: parsed.count } },
      async (tx) => {
        const updated = await tx.repositoryItem.update({
          where: { id: itemId },
          data: { citations: { increment: parsed.count } },
          select: { id: true },
        });
        return { entityId: itemId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordDownload(itemId: string): Promise<void> {
  await prisma.repositoryItem.update({ where: { id: itemId }, data: { downloads: { increment: 1 } } }).catch(() => undefined);
}

/** Read-logged item fetch (full record). */
export async function getRepositoryItemForRead(itemId: string) {
  const actor = await requireUser();
  const item = await prisma.repositoryItem.findUniqueOrThrow({
    where: { id: itemId },
    include: { files: true, project: { select: { id: true, title: true, code: true } } },
  });
  if (item.status === "PUBLISHED") {
    await prisma.repositoryItem.update({ where: { id: itemId }, data: { views: { increment: 1 } } }).catch(() => undefined);
  }
  await logReadAccess({
    actorId: actor.id, actorRole: actor.role, action: "repository.item.view",
    entityType: "RepositoryItem", entityId: item.id, entityOwnerId: item.submittedById, outcome: "ALLOWED",
  });
  return item;
}

