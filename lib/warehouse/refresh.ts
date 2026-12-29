"use server";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { writeAudit } from "@/lib/audit/log";
import { isWarehouseView, WAREHOUSE_VIEWS, type WarehouseView } from "@/lib/warehouse/views";
import { revalidateTag } from "next/cache";
import { logger } from "@/lib/log";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

/** Refresh one materialized view (CONCURRENTLY when a unique index exists). Logs outcome. */
export async function refreshView(viewName: string, triggeredBy: string): Promise<{ ok: boolean; rowsWritten: number; durationMs: number }> {
  if (!isWarehouseView(viewName)) throw new Error(`Unknown warehouse view: ${viewName}`);
  const started = Date.now();
  try {
    await prisma.$executeRawUnsafe(`REFRESH MATERIALIZED VIEW CONCURRENTLY ${viewName}`);
  } catch {
    await prisma.$executeRawUnsafe(`REFRESH MATERIALIZED VIEW ${viewName}`);
  }
  const durationMs = Date.now() - started;
  const rows = await prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM ${viewName}`);
  const rowsWritten = rows[0]?.n ?? 0;
  await prisma.warehouseRefreshLog.create({
    data: { viewName, rowsWritten, durationMs, triggeredBy, status: "SUCCESS" },
  }).catch(() => undefined);
  if (triggeredBy !== "cron") {
    await writeAudit({
      actorId: triggeredBy === "cron" ? null : triggeredBy,
      action: "warehouse.refresh", entityType: "WarehouseView", entityId: viewName,
      after: { rowsWritten, durationMs },
    }).catch(() => undefined);
  }
  revalidateTag("executive-dashboard", "max");
  return { ok: true, rowsWritten, durationMs };
}

export async function refreshAllViews(triggeredBy = "cron"): Promise<{ refreshed: number; failed: string[] }> {
  let refreshed = 0;
  const failed: string[] = [];
  for (const view of WAREHOUSE_VIEWS) {
    try {
      await refreshView(view, triggeredBy);
      refreshed++;
    } catch (err) {
      failed.push(view);
      const msg = err instanceof Error ? err.message : String(err);
      logger.error("warehouse refresh failed", { action: view, error: msg });
      await prisma.warehouseRefreshLog.create({
        data: { viewName: view, rowsWritten: 0, durationMs: 0, triggeredBy, status: "FAILURE", errorMessage: msg.slice(0, 500) },
      }).catch(() => undefined);
    }
  }
  revalidateTag("executive-dashboard", "max");
  return { refreshed, failed };
}

export async function refreshWarehouseAction(viewName?: string): Promise<ActionResult<{ refreshed: number; failed: string[] }>> {
  try {
    const actor = await requireRole("ADMIN", "INSTITUTIONAL_RESEARCHER");
    if (viewName) {
      if (!isWarehouseView(viewName)) return { ok: false, error: { code: "UNKNOWN_VIEW", status: 422, message: "View not in allowlist." } };
      const r = await refreshView(viewName as WarehouseView, actor.id);
      return { ok: true, data: { refreshed: r.ok ? 1 : 0, failed: [] } };
    }
    const r = await refreshAllViews(actor.id);
    return { ok: true, data: r };
  } catch (err) {
    return toActionError(err);
  }
}

/** Paginated preview from the materialized view (audited for researchers). */
export async function previewView(
  viewName: string,
  page = 1,
  pageSize = 100,
): Promise<ActionResult<{ rows: Record<string, unknown>[]; total: number; page: number; pageSize: number; columns: string[] }>> {
  try {
    const actor = await requireRole("ADMIN", "INSTITUTIONAL_RESEARCHER", "QUALITY_ASSURANCE_OFFICER");
    if (!isWarehouseView(viewName)) return { ok: false, error: { code: "UNKNOWN_VIEW", status: 422, message: "View not in allowlist." } };
    const safePage = Math.max(1, Math.min(page, 10000));
    const safeSize = Math.max(1, Math.min(pageSize, 100));
    const totalRows = await prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM ${viewName}`);
    const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT * FROM ${viewName} LIMIT $1 OFFSET $2`, safeSize, (safePage - 1) * safeSize,
    );
    // Serialize Decimals/Dates safely.
    const serialized = JSON.parse(JSON.stringify(rows, (_k, v) => (typeof v === "bigint" ? Number(v) : v))) as Record<string, unknown>[];
    if (actor.role === "INSTITUTIONAL_RESEARCHER") {
      await writeAudit({
        actorId: actor.id, action: "warehouse.preview", entityType: "WarehouseView", entityId: viewName,
        after: { page: safePage, pageSize: safeSize },
      }).catch(() => undefined);
    }
    return {
      ok: true,
      data: {
        rows: serialized,
        total: totalRows[0]?.n ?? 0,
        page: safePage,
        pageSize: safeSize,
        columns: serialized[0] ? Object.keys(serialized[0]) : [],
      },
    };
  } catch (err) {
    return toActionError(err);
  }
}
