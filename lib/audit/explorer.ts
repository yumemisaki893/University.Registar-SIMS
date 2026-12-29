"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { writeAudit } from "@/lib/audit/log";
import { redactDeep } from "@/lib/audit/redact";
import type { Prisma } from "@/generated/prisma/client";

export type AuditFilter = {
  actorId?: string;
  actions?: string[];
  entityType?: string;
  entityId?: string;
  from?: string;
  to?: string;
  q?: string;
  departmentId?: string;
  campusId?: string;
  page?: number;
  pageSize?: number;
};

const filterSchema = z.object({
  actorId: z.string().optional(),
  actions: z.array(z.string()).optional(),
  entityType: z.string().optional(),
  entityId: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  q: z.string().optional(),
  departmentId: z.string().optional(),
  campusId: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(100),
});

function buildWhere(f: z.infer<typeof filterSchema>): Prisma.AuditLogWhereInput {
  const where: Prisma.AuditLogWhereInput = {};
  if (f.actions?.length) where.action = { in: f.actions };
  if (f.entityType) where.entity = f.entityType;
  if (f.entityId) where.entityId = f.entityId;
  // Phase 15: department/campus filters; literal "null" = rows without scope (legacy/global actions).
  if (f.departmentId === "null") where.departmentId = null;
  else if (f.departmentId) where.departmentId = f.departmentId;
  if (f.campusId === "null") where.campusId = null;
  else if (f.campusId) where.campusId = f.campusId;
  if (f.actorId === "system" || f.actorId === "public") {
    where.userId = null;
    where.metadata = { path: ["after", "actorKind"], equals: f.actorId } as Prisma.JsonFilter;
  } else if (f.actorId) {
    where.userId = f.actorId;
  }
  if (f.from || f.to) {
    where.createdAt = {
      ...(f.from ? { gte: new Date(f.from) } : {}),
      ...(f.to ? { lte: new Date(f.to) } : {}),
    };
  }
  return where;
}

export type AuditSearchResult = {
  rows: Record<string, unknown>[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export async function searchAudit(input: unknown): Promise<AuditSearchResult> {
  await requireRole("ADMIN");
  const f = filterSchema.parse(input ?? {});
  const where = buildWhere(f);
  // Free-text over metadata JSON: bounded in-memory post-filter (cap scan at 5000).
  if (f.q) {
    const scanned = await prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 5000,
      include: { user: { select: { email: true, name: true, role: true } } },
    });
    const needle = f.q.toLowerCase();
    const matched = scanned.filter((r) => JSON.stringify(r.metadata ?? {}).toLowerCase().includes(needle));
    const total = matched.length;
    const rows = matched.slice((f.page - 1) * f.pageSize, f.page * f.pageSize);
    return {
      rows: JSON.parse(JSON.stringify(rows)) as Record<string, unknown>[],
      total,
      page: f.page,
      pageSize: f.pageSize,
      totalPages: Math.max(1, Math.ceil(total / f.pageSize)),
    };
  }
  const [total, rows] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (f.page - 1) * f.pageSize,
      take: f.pageSize,
      include: { user: { select: { email: true, name: true, role: true } } },
    }),
  ]);
  return {
    rows: JSON.parse(JSON.stringify(rows)) as Record<string, unknown>[],
    total,
    page: f.page,
    pageSize: f.pageSize,
    totalPages: Math.max(1, Math.ceil(total / f.pageSize)),
  };
}

export async function exportAudit(
  kind: "csv" | "json",
  filterInput: unknown,
): Promise<{ ok: boolean; filename?: string; content?: string; error?: string }> {
  try {
    const actor = await requireRole("ADMIN");
    const f = filterSchema.parse({ ...(filterInput as Record<string, unknown>), page: 1, pageSize: 100 });
    const rows = await prisma.auditLog.findMany({
      where: buildWhere({ ...f, q: undefined }),
      orderBy: { createdAt: "desc" },
      take: 10_000,
      include: { user: { select: { email: true } } },
    });
    const needle = f.q?.toLowerCase();
    const matched = needle
      ? rows.filter((r) => JSON.stringify(r.metadata ?? {}).toLowerCase().includes(needle))
      : rows;
    await writeAudit({
      actorId: actor.id,
      action: "audit.export",
      entityType: "AuditLog",
      after: { kind, count: matched.length, filter: f },
    });
    const clean = matched.map((r) => ({ ...r, metadata: redactDeep(r.metadata) }));
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    if (kind === "json") {
      return { ok: true, filename: `audit-${stamp}.json`, content: JSON.stringify(clean, null, 2) };
    }
    const headers = ["id", "createdAt", "actor", "action", "entity", "entityId", "before", "after"];
    const esc = (v: unknown) => {
      const s = v === null || v === undefined ? "" : typeof v === "string" ? v : JSON.stringify(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = clean.map((r) => {
      const meta = (r.metadata ?? {}) as { before?: unknown; after?: unknown };
      return [
        r.id, r.createdAt.toISOString(), r.user?.email ?? "", r.action, r.entity, r.entityId ?? "",
        esc(redactDeep(meta.before)), esc(redactDeep(meta.after)),
      ].map(esc).join(",");
    });
    return { ok: true, filename: `audit-${stamp}.csv`, content: [headers.join(","), ...lines].join("\n") };
  } catch (err) {
    return { ok: false, error: toActionError(err).error.message };
  }
}
