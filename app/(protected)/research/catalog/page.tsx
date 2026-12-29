import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { DataAccessRequestForm, DatasetExportButton } from "@/components/enterprise/forms";
import { previewDataset } from "@/lib/warehouse/catalog";

async function ResearchCatalogPageContent({ searchParams }: PageProps<"/research/catalog">) {
  await requireRole("INSTITUTIONAL_RESEARCHER", "ADMIN", "REGISTRAR_DIRECTOR", "ICT_SENIOR", "DEPARTMENT_HEAD", "DEPARTMENT_ADMIN");
  const sp = await searchParams;
  const previewCode = typeof sp?.preview === "string" ? sp.preview : undefined;
  const [domains, datasets, cubes] = await Promise.all([
    prisma.dataDomain.findMany({ orderBy: { code: "asc" } }).catch(() => []),
    prisma.dataDataset.findMany({ orderBy: [{ domain: { code: "asc" } }, { code: "asc" }], include: { domain: { select: { code: true } } } }).catch(() => []),
    prisma.olapCube.findMany({ orderBy: { code: "asc" } }).catch(() => []),
  ]);
  const preview = previewCode ? await previewDataset(previewCode).catch(() => null) : null;
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Data Catalog</h1>
      <p className="text-sm text-muted-foreground">Governed warehouse catalog over the Phase 11 materialized views. PII requires an approved access grant; PHI is ADMIN-only. Previews are capped at 100 rows and audited.</p>
      <div className="flex flex-wrap gap-2">
        {domains.map((d) => <Badge key={d.id} variant="outline">{d.code} · {d.classification}</Badge>)}
      </div>
      <div className="space-y-1">
        {datasets.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{d.code}</span>
            <Badge variant="outline">{d.domain.code}</Badge>
            <Badge>{d.kind.replace(/_/g, " ")}</Badge>
            <Badge variant={d.classification === "PHI" ? "destructive" : d.classification === "PII" ? "secondary" : "outline"}>{d.classification}</Badge>
            {d.pii && <Badge variant="secondary">PII</Badge>}
            {d.phi && <Badge variant="destructive">PHI</Badge>}
            <span className="text-muted-foreground">{d.refreshCadence ?? "—"}{d.lastRefreshedAt ? ` · refreshed ${d.lastRefreshedAt.toISOString().slice(0, 10)}` : ""}</span>
            <Link className="underline" href={`/research/catalog/lineage/${d.code}`}>Lineage</Link>
            <Link className="underline" href={`/research/catalog?preview=${d.code}`}>Preview</Link>
            <DatasetExportButton datasetCode={d.code} />
          </div>
        ))}
        {datasets.length === 0 && <p className="text-sm text-muted-foreground">No datasets registered yet (seed creates them from Phase 11 views).</p>}
      </div>
      <div className="space-y-1">
        <h2 className="font-semibold">OLAP cubes</h2>
        {cubes.map((c) => (
          <p key={c.id} className="text-sm"><Link className="underline" href={`/research/cubes/${c.code}`}>{c.code}</Link> — {c.name} <span className="text-muted-foreground">({c.factDatasetCode} · {c.rowCount ?? "not built"} rows{c.lastBuiltAt ? ` · built ${c.lastBuiltAt.toISOString().slice(0, 10)}` : ""})</span></p>
        ))}
      </div>
      <DataAccessRequestForm datasets={datasets.map((d) => ({ code: d.code }))} />
      {previewCode && (
        <div className="space-y-2 rounded-md border p-4">
          <h2 className="font-semibold">Preview: {previewCode}</h2>
          {preview?.ok ? (
            <div className="overflow-auto">
              <table className="w-full text-xs">
                <thead><tr className="border-b text-left">{preview.data.columns.map((c) => <th key={c} className="p-1">{c}</th>)}</tr></thead>
                <tbody>{preview.data.rows.map((r, i) => <tr key={i} className="border-b last:border-0">{preview.data.columns.map((c) => <td key={c} className="p-1">{String(r[c] ?? "")}</td>)}</tr>)}</tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-destructive">{preview && !preview.ok ? preview.error.message : "Preview unavailable."}</p>
          )}
        </div>
      )}
    </section>
  );
}

export default function ResearchCatalogPage(props: Parameters<typeof ResearchCatalogPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ResearchCatalogPageContent {...props} />
    </Suspense>
  );
}
