"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { ForbiddenError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { documentControlRecordSchema, policyDocumentSchema } from "@/lib/research/schemas";
import { coded, fail, sanitizeRichText, type ActionResult } from "@/lib/research/shared";

const ADMIN_ROLES = ["ADMIN"] as const;
const KM_ROLES = ["KNOWLEDGE_MANAGER", "ADMIN"] as const;

export async function createPolicyDocument(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = policyDocumentSchema.parse(input);
    const actor = await requireUser();
    if (!["ADMIN", "KNOWLEDGE_MANAGER"].includes(actor.role)) throw new ForbiddenError("ADMIN or KNOWLEDGE_MANAGER required.");
    const row = await withAudit(
      { action: "knowledge.policy.create", entityType: "PolicyDocument", roles: ["ADMIN", "KNOWLEDGE_MANAGER"] },
      async (tx) => {
        const created = await tx.policyDocument.create({
          data: {
            code: data.code, title: data.title, documentNumber: data.documentNumber,
            category: data.category, summary: data.summary ? sanitizeRichText(data.summary) : null,
            content: sanitizeRichText(data.content),
            effectiveDate: data.effectiveDate, expiryDate: data.expiryDate ?? null,
            approvedById: actor.id, approvedAt: new Date(),
            approvingBody: data.approvingBody, resolutionNumber: data.resolutionNumber ?? null,
            fullTextBlobUrl: data.fullTextBlobUrl ?? null,
            keywordsJson: (data.keywordsJson ?? null) as never,
            nextReviewAt: data.nextReviewAt ?? null,
            status: "DRAFT",
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updatePolicyDocument(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = policyDocumentSchema.partial().parse(input);
    const actor = await requireUser();
    if (!["ADMIN", "KNOWLEDGE_MANAGER"].includes(actor.role)) throw new ForbiddenError("ADMIN or KNOWLEDGE_MANAGER required.");
    const row = await withAudit(
      { action: "knowledge.policy.update", entityType: "PolicyDocument", roles: ["ADMIN", "KNOWLEDGE_MANAGER"] },
      async (tx) => {
        const updated = await tx.policyDocument.update({
          where: { id },
          data: {
            ...(data.title !== undefined ? { title: data.title } : {}),
            ...(data.content !== undefined ? { content: sanitizeRichText(data.content) } : {}),
            ...(data.summary !== undefined ? { summary: data.summary ? sanitizeRichText(data.summary) : null } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function approvePolicy(id: string, input: { approvedById: string; approvingBody: string; resolutionNumber?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({
      approvedById: z.string().min(1),
      approvingBody: z.string().trim().min(1, "approvingBody is required (e.g. Board of Regents)."),
      resolutionNumber: z.string().trim().optional(),
    }).parse(input);
    const row = await withAudit(
      { action: "knowledge.policy.approve", entityType: "PolicyDocument", roles: [...ADMIN_ROLES] },
      async (tx) => {
        const updated = await tx.policyDocument.update({
          where: { id },
          data: {
            status: "ACTIVE", approvedById: parsed.approvedById, approvedAt: new Date(),
            approvingBody: parsed.approvingBody, resolutionNumber: parsed.resolutionNumber ?? null,
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/** Amend: new version row superseding the prior (prior → AMENDED). Never edit controlled text in place. */
export async function amendPolicy(id: string, input: { amendmentBlobUrl?: string; changeSummary: string; content?: string; effectiveDate?: string | Date }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({
      amendmentBlobUrl: z.string().optional(),
      changeSummary: z.string().trim().min(5),
      content: z.string().optional(),
      effectiveDate: z.coerce.date().optional(),
    }).parse(input);
    const row = await withAudit(
      { action: "knowledge.policy.amend", entityType: "PolicyDocument", roles: [...ADMIN_ROLES], contextJson: { changeSummary: parsed.changeSummary } },
      async (tx, actor) => {
        const prior = await tx.policyDocument.findUniqueOrThrow({ where: { id } });
        const created = await tx.policyDocument.create({
          data: {
            code: `${prior.code}-A${Date.now() % 100000}`,
            title: prior.title, documentNumber: prior.documentNumber,
            category: prior.category, summary: prior.summary,
            content: parsed.content ? sanitizeRichText(parsed.content) : prior.content,
            effectiveDate: parsed.effectiveDate ?? new Date(), expiryDate: prior.expiryDate,
            approvedById: actor.id, approvedAt: new Date(),
            approvingBody: prior.approvingBody, resolutionNumber: prior.resolutionNumber ?? null,
            supersedesId: prior.id,
            fullTextBlobUrl: parsed.amendmentBlobUrl ?? prior.fullTextBlobUrl,
            keywordsJson: prior.keywordsJson as never,
            status: "ACTIVE",
          },
          select: { id: true },
        });
        await tx.policyDocument.update({ where: { id }, data: { status: "AMENDED" } });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function repealPolicy(id: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(5) }).parse({ reason });
    const row = await withAudit(
      { action: "knowledge.policy.repeal", entityType: "PolicyDocument", roles: [...ADMIN_ROLES], contextJson: { reason: parsed.reason } },
      async (tx) => {
        const updated = await tx.policyDocument.update({ where: { id }, data: { status: "REPEALED" }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

// ── Document control ─────────────────────────────────────────────────────────
export async function createDocumentControlRecord(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = documentControlRecordSchema.parse(input);
    const actor = await requireUser();
    if (!(KM_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("KNOWLEDGE_MANAGER or ADMIN required.");
    const row = await withAudit(
      { action: "knowledge.doccontrol.create", entityType: "DocumentControlRecord", roles: [...KM_ROLES], departmentId: data.ownerDepartmentId ?? null },
      async (tx) => {
        const created = await tx.documentControlRecord.create({
          data: {
            documentType: data.documentType, title: data.title, version: data.version,
            ownerDepartmentId: data.ownerDepartmentId ?? null,
            approvedById: actor.id, approvedAt: new Date(),
            effectiveDate: data.effectiveDate, nextReviewDate: data.nextReviewDate ?? null,
            blobUrl: data.blobUrl, changeSummary: data.changeSummary ?? null,
            distributionJson: (data.distributionJson ?? null) as never,
            supersedesId: data.supersedesId ?? null,
          },
          select: { id: true },
        });
        if (data.supersedesId) {
          await tx.documentControlRecord.update({
            where: { id: data.supersedesId },
            data: { isObsolete: true, obsoleteDate: new Date() },
          }).catch(() => undefined);
        }
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateDocumentControlRecord(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = documentControlRecordSchema.partial().parse(input);
    const actor = await requireUser();
    if (!(KM_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("KNOWLEDGE_MANAGER or ADMIN required.");
    const existing = await prisma.documentControlRecord.findUniqueOrThrow({ where: { id } });
    if (existing.isObsolete) throw coded("DOCUMENT_OBSOLETE", 409, "Obsolete controlled documents cannot be edited in place — create a new version superseding it.");
    const row = await withAudit(
      { action: "knowledge.doccontrol.update", entityType: "DocumentControlRecord", roles: [...KM_ROLES], departmentId: existing.ownerDepartmentId },
      async (tx) => {
        const updated = await tx.documentControlRecord.update({
          where: { id },
          data: {
            ...(data.title !== undefined ? { title: data.title } : {}),
            ...(data.nextReviewDate !== undefined ? { nextReviewDate: data.nextReviewDate } : {}),
            ...(data.changeSummary !== undefined ? { changeSummary: data.changeSummary } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function markObsolete(id: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(5) }).parse({ reason });
    const actor = await requireUser();
    if (!(KM_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("KNOWLEDGE_MANAGER or ADMIN required.");
    const row = await withAudit(
      { action: "knowledge.doccontrol.obsolete", entityType: "DocumentControlRecord", roles: [...KM_ROLES], contextJson: { reason: parsed.reason } },
      async (tx) => {
        const updated = await tx.documentControlRecord.update({
          where: { id },
          data: { isObsolete: true, obsoleteDate: new Date(), changeSummary: parsed.reason },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function reviewDocument(id: string, input: { reviewedById: string; notes?: string; nextReviewDate?: string | Date }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({
      reviewedById: z.string().min(1),
      notes: z.string().trim().optional(),
      nextReviewDate: z.coerce.date().optional(),
    }).parse(input);
    const actor = await requireUser();
    if (!(KM_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("KNOWLEDGE_MANAGER or ADMIN required.");
    const row = await withAudit(
      { action: "knowledge.doccontrol.review", entityType: "DocumentControlRecord", roles: [...KM_ROLES], contextJson: { notes: parsed.notes ?? null } },
      async (tx) => {
        const updated = await tx.documentControlRecord.update({
          where: { id },
          data: {
            approvedById: parsed.reviewedById, approvedAt: new Date(),
            ...(parsed.nextReviewDate ? { nextReviewDate: parsed.nextReviewDate } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    void actor;
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}
