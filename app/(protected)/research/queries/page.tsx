import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { VIEW_COLUMNS, WAREHOUSE_VIEWS, type WarehouseView } from "@/lib/warehouse/views";
import { runViewQuery } from "@/lib/research/saved-reports";
import type { ReportQuery } from "@/lib/research/query-builder";
import { SavedReportForm } from "@/components/qa/forms";
import { Badge } from "@/components/ui/badge";

async function ResearchQueriesPageContent({ searchParams }: PageProps<"/research/queries">) {
  await requireRole("ADMIN", "INSTITUTIONAL_RESEARCHER");
  const sp = await searchParams;
  const viewName = typeof sp?.view === "string" && (WAREHOUSE_VIEWS as readonly string[]).includes(sp.view) ? sp.view : WAREHOUSE_VIEWS[0]!;
  const groupBy = typeof sp?.groupBy === "string" && sp.groupBy ? sp.groupBy.split(",") : [];
  const metricCol = typeof sp?.metric === "string" && sp.metric ? sp.metric : "*";
  const agg = typeof sp?.agg === "string" && ["count", "sum", "avg", "min", "max"].includes(sp.agg) ? sp.agg : "count";
  const filterCol = typeof sp?.filterCol === "string" && sp.filterCol ? sp.filterCol : undefined;
  const filterVal = typeof sp?.filterVal === "string" && sp.filterVal ? sp.filterVal : undefined;

  const query: ReportQuery = {
    groupBy,
    metrics: [{ column: metricCol, agg: agg as "count" | "sum" | "avg" | "min" | "max" }],
    ...(filterCol && filterVal ? { filters: [{ column: filterCol, op: "eq" as const, value: filterVal }] } : {}),
  };
  let rows: Record<string, unknown>[] = [];
  let error: string | null = null;
  try {
    rows = await runViewQuery(viewName, query, 1, 100);
  } catch (err) {
    error = err instanceof Error ? err.message : "Query failed.";
  }
  const columns = VIEW_COLUMNS[viewName as WarehouseView];

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Query Builder</h1>
      <p className="text-sm text-muted-foreground">Allowlisted views and columns only — no freeform SQL. Disallowed columns return <span className="font-mono">COLUMN_NOT_ALLOWED</span>.</p>
      <form method="get" className="grid gap-2 rounded-md border p-3 sm:grid-cols-3">
        <label className="block space-y-1 text-sm">View<select name="view" className="flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm" defaultValue={viewName}>{WAREHOUSE_VIEWS.map((v) => <option key={v}>{v}</option>)}</select></label>
        <label className="block space-y-1 text-sm">Group by (comma list)<input name="groupBy" defaultValue={groupBy.join(",")} className="flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm" /></label>
        <label className="block space-y-1 text-sm">Aggregate
          <select name="agg" className="flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm" defaultValue={agg}>{["count", "sum", "avg", "min", "max"].map((a) => <option key={a}>{a}</option>)}</select>
        </label>
        <label className="block space-y-1 text-sm">Metric column<select name="metric" className="flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm" defaultValue={metricCol}><option value="*">*</option>{columns.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="block space-y-1 text-sm">Filter column<select name="filterCol" className="flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm" defaultValue={filterCol ?? ""}><option value="">— none —</option>{columns.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="block space-y-1 text-sm">Filter value<input name="filterVal" defaultValue={filterVal ?? ""} className="flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm" /></label>
        <div className="sm:col-span-3"><button type="submit" className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground">Run query</button></div>
      </form>
      <div className="flex flex-wrap gap-1">
        {columns.map((c) => <Badge key={c} variant="outline" className="font-mono">{c}</Badge>)}
      </div>
      {error ? (
        <p className="text-sm text-destructive" role="alert">{error}</p>
      ) : (
        <div className="overflow-auto rounded-md border">
          <table className="w-full text-xs">
            <thead><tr className="border-b text-left text-muted-foreground">{(rows[0] ? Object.keys(rows[0]) : []).map((c) => <th key={c} className="p-1.5">{c}</th>)}</tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-b last:border-0">{Object.values(r).map((v, j) => <td key={j} className="p-1.5">{v === null ? "—" : String(v)}</td>)}</tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No rows.</p>}
        </div>
      )}
      <SavedReportForm views={WAREHOUSE_VIEWS} />
    </section>
  );
}

export default function ResearchQueriesPage(props: Parameters<typeof ResearchQueriesPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ResearchQueriesPageContent {...props} />
    </Suspense>
  );
}
