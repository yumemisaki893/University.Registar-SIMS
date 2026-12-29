import "server-only";
import { z } from "zod";
import { isWarehouseView, VIEW_COLUMNS, type WarehouseView } from "@/lib/warehouse/views";

export interface ReportQuery {
  filters?: { column: string; op: "eq" | "gte" | "lte" | "contains"; value: string }[];
  groupBy?: string[];
  metrics?: { column: string; agg: "count" | "sum" | "avg" | "min" | "max" }[];
  orderBy?: { column: string; dir: "asc" | "desc" }[];
}

export const querySchema = z.object({
  filters: z.array(z.object({
    column: z.string(), op: z.enum(["eq", "gte", "lte", "contains"]), value: z.string(),
  })).optional(),
  groupBy: z.array(z.string()).optional(),
  metrics: z.array(z.object({ column: z.string(), agg: z.enum(["count", "sum", "avg", "min", "max"]) })).optional(),
  orderBy: z.array(z.object({ column: z.string(), dir: z.enum(["asc", "desc"]) })).optional(),
});

/**
 * Build a safe SELECT over an allowlisted materialized view.
 * Any column outside VIEW_COLUMNS → COLUMN_NOT_ALLOWED (no freeform SQL, spec rule).
 */
export function buildViewQuery(viewName: string, query: ReportQuery): { sql: string; params: unknown[] } {
  if (!isWarehouseView(viewName)) {
    const e = new Error("Unknown view."); Object.assign(e, { code: "UNKNOWN_VIEW", status: 422 }); throw e;
  }
  const allowed = VIEW_COLUMNS[viewName as WarehouseView];
  const assertCol = (c: string) => {
    if (!allowed.includes(c)) {
      const e = new Error(`COLUMN_NOT_ALLOWED: ${c}`); Object.assign(e, { code: "COLUMN_NOT_ALLOWED", status: 422 }); throw e;
    }
  };
  const params: unknown[] = [];
  const groupBy = query.groupBy ?? [];
  groupBy.forEach(assertCol);
  const metrics = query.metrics ?? [];
  metrics.forEach((m) => { if (m.column !== "*") assertCol(m.column); });
  query.filters?.forEach((f) => assertCol(f.column));
  query.orderBy?.forEach((o) => assertCol(o.column));

  const quote = (c: string) => `"${c.replace(/"/g, "")}"`;
  const selectParts = [
    ...groupBy.map(quote),
    ...metrics.map((m) => m.column === "*" ? `count(*) AS "count"` : `${m.agg}(${quote(m.column)}) AS "${m.agg}_${m.column}"`),
  ];
  if (!selectParts.length) selectParts.push("*");
  let sql = `SELECT ${selectParts.join(", ")} FROM ${viewName}`;
  if (query.filters?.length) {
    const clauses = query.filters.map((f) => {
      params.push(f.value);
      const op = f.op === "eq" ? "=" : f.op === "gte" ? ">=" : f.op === "lte" ? "<=" : "ILIKE";
      const val = f.op === "contains" ? `%${f.value}%` : f.value;
      params[params.length - 1] = val;
      return `${quote(f.column)} ${op} $${params.length}`;
    });
    sql += ` WHERE ${clauses.join(" AND ")}`;
  }
  if (groupBy.length) sql += ` GROUP BY ${groupBy.map(quote).join(", ")}`;
  if (query.orderBy?.length) {
    sql += ` ORDER BY ${query.orderBy.map((o) => `${quote(o.column)} ${o.dir.toUpperCase()}`).join(", ")}`;
  }
  return { sql, params };
}

