import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { RefreshWarehouseButton } from "@/components/qa/forms";
import { WAREHOUSE_VIEWS } from "@/lib/warehouse/views";

async function DatasetsPageContent({ searchParams }: PageProps<"/research/datasets">) {
  const user = await requireRole("ADMIN", "INSTITUTIONAL_RESEARCHER");
  const sp = await searchParams;
  const previewView = typeof sp?.preview === "string" ? sp.preview : undefined;
  const page = typeof sp?.page === "string" ? Number(sp.page) || 1 : 1;

  const logs = await prisma.warehouseRefreshLog.findMany({ orderBy: { refreshedAt: "desc" }, take: 200 }).catch(() => []);
  const lastByView = new Map<string, (typeof logs)[number]>();
  for (const l of logs) if (!lastByView.has(l.viewName)) lastByView.set(l.viewName, l);
  const counts = await Promise.all(WAREHOUSE_VIEWS.map(async (v) => {
    const rows = await prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM ${v}`).catch(() => [{ n: 0 }]);
    return { view: v, count: rows[0]?.n ?? 0 };
  }));

  let previewRows: Record<string, unknown>[] = [];
  let previewTotal = 0;
  if (previewView && (WAREHOUSE_VIEWS as readonly string[]).includes(previewView)) {
    const { previewView: pv } = await import("@/lib/warehouse/refresh");
    void user;
    const res = await pv(previewView, page, 100).catch(() => null);
    if (res?.ok) { previewRows = res.data.rows; previewTotal = res.data.total; }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Warehouse Datasets</h1>
        <RefreshWarehouseButton />
      </div>
      <div className="space-y-1">
        {counts.map(({ view, count }) => {
          const last = lastByView.get(view);
          return (
            <div key={view} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
              <span className="font-mono font-medium">{view}</span>
              <span className="text-muted-foreground">{count} rows</span>
              {last ? (
                <Badge variant={last.status === "SUCCESS" ? "default" : "destructive"}>
                  {last.status} · {last.refreshedAt.toISOString().slice(0, 16).replace("T", " ")} · {last.durationMs}ms
                </Badge>
              ) : (
                <Badge variant="secondary">never refreshed</Badge>
              )}
              <Link className="ml-auto underline" href={`/research/datasets?preview=${view}`}>Preview</Link>
            </div>
          );
        })}
      </div>
      {previewView && (
        <div className="space-y-2">
          <h2 className="font-semibold">Preview — {previewView} (page {page}, {previewTotal} rows)</h2>
          <div className="overflow-auto rounded-md border">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  {(previewRows[0] ? Object.keys(previewRows[0]) : []).map((c) => <th key={c} className="p-1.5">{c}</th>)}
                </tr>
              </thead>
              <tbody>
                {previewRows.map((r, i) => (
                  <tr key={i} className="border-b last:border-0">
                    {Object.values(r).map((v, j) => <td key={j} className="p-1.5">{v === null ? "—" : String(v)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
            {previewRows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No rows.</p>}
          </div>
          <div className="flex gap-2 text-sm">
            {page > 1 && <Link className="inline-flex min-h-11 items-center gap-1 underline" href={`/research/datasets?preview=${previewView}&page=${page - 1}`}><ArrowLeft className="size-4" aria-hidden /> Prev</Link>}
            {(page * 100) < previewTotal && <Link className="inline-flex min-h-11 items-center gap-1 underline" href={`/research/datasets?preview=${previewView}&page=${page + 1}`}>Next <ArrowRight className="size-4" aria-hidden /></Link>}
          </div>
        </div>
      )}
    </section>
  );
}

export default function DatasetsPage(props: Parameters<typeof DatasetsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <DatasetsPageContent {...props} />
    </Suspense>
  );
}
