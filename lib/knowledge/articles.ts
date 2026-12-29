"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { ForbiddenError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { knowledgeArticleSchema } from "@/lib/research/schemas";
import { coded, fail, sanitizeRichText, type ActionResult } from "@/lib/research/shared";
import { nextSequence, pad5 } from "@/lib/continuing/shared";
import { accessibleDepartmentIds } from "@/lib/governance/scope";
import { notify } from "@/lib/notifications/send";

const MANAGER_ROLES = ["KNOWLEDGE_MANAGER", "ADMIN"] as const;

export async function createKnowledgeArticle(input: unknown): Promise<ActionResult<{ id: string; code: string }>> {
  try {
    const data = knowledgeArticleSchema.parse(input);
    const actor = await requireUser();
    const isManager = (MANAGER_ROLES as readonly string[]).includes(actor.role);
    const year = new Date().getFullYear();
    const row = await withAudit(
      { action: "knowledge.article.create", entityType: "KnowledgeArticle", roles: ["KNOWLEDGE_MANAGER", "ADMIN", "FACULTY"] },
      async (tx) => {
        const seq = await nextSequence(tx, `knowledge-${year}`);
        const created = await tx.knowledgeArticle.create({
          data: {
            code: `KB-${year}-${pad5(seq)}`,
            title: data.title,
            summary: data.summary ? sanitizeRichText(data.summary) : null,
            content: sanitizeRichText(data.content),
            category: data.category, tagsJson: data.tagsJson as never,
            authorId: actor.id, ownerDepartmentId: data.ownerDepartmentId ?? null,
            visibility: data.visibility,
            reviewCycleMonths: data.reviewCycleMonths ?? null,
            attachmentsJson: (data.attachmentsJson ?? null) as never,
            status: isManager ? "DRAFT" : "UNDER_REVIEW",
          },
          select: { id: true, code: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    void isManager;
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateKnowledgeArticle(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = knowledgeArticleSchema.partial().parse(input);
    const actor = await requireUser();
    const article = await prisma.knowledgeArticle.findUniqueOrThrow({ where: { id } });
    const isManager = (MANAGER_ROLES as readonly string[]).includes(actor.role);
    if (article.authorId !== actor.id && !isManager) throw new ForbiddenError("Only the author or KNOWLEDGE_MANAGER may edit this article.");
    const row = await withAudit(
      { action: "knowledge.article.update", entityType: "KnowledgeArticle", roles: ["KNOWLEDGE_MANAGER", "ADMIN", "FACULTY"], departmentId: article.ownerDepartmentId },
      async (tx) => {
        const updated = await tx.knowledgeArticle.update({
          where: { id },
          data: {
            ...(data.title !== undefined ? { title: data.title } : {}),
            ...(data.summary !== undefined ? { summary: data.summary ? sanitizeRichText(data.summary) : null } : {}),
            ...(data.content !== undefined ? { content: sanitizeRichText(data.content), version: { increment: 1 } } : {}),
            ...(data.tagsJson !== undefined ? { tagsJson: data.tagsJson as never } : {}),
            ...(data.visibility !== undefined ? { visibility: data.visibility } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function submitForReview(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const article = await prisma.knowledgeArticle.findUniqueOrThrow({ where: { id } });
    if (article.authorId !== actor.id && !(MANAGER_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("Only the author or KNOWLEDGE_MANAGER may submit for review.");
    const row = await withAudit(
      { action: "knowledge.article.submit", entityType: "KnowledgeArticle", roles: ["KNOWLEDGE_MANAGER", "ADMIN", "FACULTY"] },
      async (tx) => {
        const updated = await tx.knowledgeArticle.update({ where: { id }, data: { status: "UNDER_REVIEW" }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function approveArticle(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    if (!(MANAGER_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("KNOWLEDGE_MANAGER or ADMIN required.");
    const row = await withAudit(
      { action: "knowledge.article.approve", entityType: "KnowledgeArticle", roles: [...MANAGER_ROLES] },
      async (tx) => {
        const article = await tx.knowledgeArticle.findUniqueOrThrow({ where: { id } });
        const nextReviewAt = article.reviewCycleMonths ? new Date(Date.now() + article.reviewCycleMonths * 30 * 86400000) : null;
        const updated = await tx.knowledgeArticle.update({
          where: { id },
          data: { status: "APPROVED", reviewedById: actor.id, lastReviewedAt: new Date(), nextReviewAt },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function publishArticle(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    if (!(MANAGER_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("KNOWLEDGE_MANAGER or ADMIN required.");
    const row = await withAudit(
      { action: "knowledge.article.publish", entityType: "KnowledgeArticle", roles: [...MANAGER_ROLES] },
      async (tx) => {
        const article = await tx.knowledgeArticle.findUniqueOrThrow({ where: { id } });
        if (article.status !== "APPROVED") throw coded("NOT_APPROVED", 409, "Only APPROVED articles can be published.");
        const updated = await tx.knowledgeArticle.update({ where: { id }, data: { status: "PUBLISHED" }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function archiveArticle(id: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(5) }).parse({ reason });
    const actor = await requireUser();
    if (!(MANAGER_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("KNOWLEDGE_MANAGER or ADMIN required.");
    const row = await withAudit(
      { action: "knowledge.article.archive", entityType: "KnowledgeArticle", roles: [...MANAGER_ROLES], contextJson: { reason: parsed.reason } },
      async (tx) => {
        const updated = await tx.knowledgeArticle.update({ where: { id }, data: { status: "ARCHIVED" }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function markHelpful(id: string, helpful: boolean): Promise<ActionResult<{ helpfulCount: number }>> {
  try {
    await requireUser();
    const updated = await prisma.knowledgeArticle.update({
      where: { id },
      data: helpful ? { helpfulCount: { increment: 1 } } : { unhelpfulCount: { increment: 1 } },
      select: { helpfulCount: true },
    });
    return { ok: true, data: { helpfulCount: updated.helpfulCount } };
  } catch (err) { return fail(err); }
}

/** Visibility-filtered search (server-side enforcement; public variant in /knowledge-base page). */
export async function searchKnowledgeArticles(q: string): Promise<Array<Record<string, unknown>>> {
  const actor = await requireUser();
  const deptIds = await accessibleDepartmentIds(actor).catch(() => null);
  const rows = await prisma.knowledgeArticle.findMany({
    where: {
      status: { in: ["PUBLISHED", "APPROVED"] },
      ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" as const } }, { summary: { contains: q, mode: "insensitive" as const } }, { content: { contains: q, mode: "insensitive" as const } }] } : {}),
    },
    orderBy: { updatedAt: "desc" },
    take: 200,
  }).catch(() => []);
  // The OR visibility clause above is combined with the q clause by Prisma AND semantics
  // only when both are top-level keys — Prisma maps multiple OR keys by later override,
  // so re-filter visibility in memory for correctness.
  const visible = rows.filter((a) => {
    if (a.visibility === "PUBLIC" || a.visibility === "INSTITUTION") return true;
    if (a.visibility === "DEPARTMENT") return deptIds ? deptIds.has(a.ownerDepartmentId ?? "") : false;
    if (a.visibility === "RESTRICTED") return actor.role === "KNOWLEDGE_MANAGER" || actor.role === "ADMIN";
    if (a.visibility === "ADMIN_ONLY") return actor.role === "ADMIN";
    return false;
  });
  return visible as unknown as Array<Record<string, unknown>>;
}

/** Daily sweep: articles due for review within KNOWLEDGE_REVIEW_REMINDER_DAYS (30). */
export async function runKnowledgeReviewSweep(): Promise<{ notified: number }> {
  const days = Number(process.env.KNOWLEDGE_REVIEW_REMINDER_DAYS ?? 30) || 30;
  const due = await prisma.knowledgeArticle.findMany({
    where: { status: "PUBLISHED", nextReviewAt: { lte: new Date(Date.now() + days * 86400000), gte: new Date() } },
    take: 500,
  }).catch(() => []);
  let notified = 0;
  for (const a of due) {
    const managers = await prisma.user.findMany({ where: { role: { in: ["KNOWLEDGE_MANAGER", "ADMIN"] } }, select: { id: true } }).catch(() => []);
    for (const m of managers) {
      await notify({ recipientId: m.id, type: "knowledge.article.review.due", title: "Knowledge article review due", body: `${a.code}: ${a.title}`, linkUrl: "/knowledge/articles" }).catch(() => undefined);
      notified++;
    }
    await notify({ recipientId: a.authorId, type: "knowledge.article.review.due", title: "Your article is due for review", body: a.title, linkUrl: "/knowledge/articles" }).catch(() => undefined);
    notified++;
  }
  await writeAudit({ actorId: null, action: "knowledge.article.update", entityType: "KnowledgeArticle", entityId: null, after: { sweep: true, notified, actorKind: "SYSTEM" } }).catch(() => undefined);
  return { notified };
}
