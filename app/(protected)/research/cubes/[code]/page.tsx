import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { CubeBuildButton, DatasetExportButton } from "@/components/enterprise/forms";
import { queryCubeAction } from "@/lib/warehouse/catalog";

async function CubePageContent({ params }: PageProps<"/research/cubes/[code]">) {
  await requireRole("INSTITUTIONAL_RESEARCHER", "ADMIN", "REGISTRAR_DIRECTOR", "ICT_SENIOR", "DEPARTMENT_HEAD", "DEPARTMENT_ADMIN");
  const { code } = await params;
  const cube = await prisma.olapCube.findUnique({ where: { code } }).catch(() => null);
  if (!cube) return <p className="text-sm text-destructive">Cube not found: {code}</p>;
  const result = await queryCubeAction(code, { limit: 100 }).catch(() => null);
  const dims = (cube.dimensionsJson as Array<{ name: string; keyField: string }>) ?? [];
  const measures = (cube.measuresJson as Array<{ name: string; aggregation: string; field: string }>) ?? [];
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{cube.name}</h1>
        <Badge variant="outline">{cube.code}</Badge>
        <Badge variant="secondary">{cube.classification}</Badge>
        <CubeBuildButton code={cube.code} />
        <DatasetExportButton datasetCode={cube.code} />
        <Link className="text-sm underline" href="/research/catalog">Catalog</Link>
      </div>
      <p className="text-sm text-muted-foreground">
        Fact: {cube.factDatasetCode} · Dimensions: {dims.map((d) => d.name).join(", ")} · Measures: {measures.map((m) => `${m.aggregation}(${m.field})`).join(", ")}
        {" "}· {cube.rowCount ?? "not built"} rows{cube.lastBuiltAt ? ` · built ${cube.lastBuiltAt.toISOString().slice(0, 16).replace("T", " ")}` : ""}
      </p>
      {result?.ok ? (
        <div className="overflow-auto rounded-md border">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-muted-foreground">{result.data.columns.map((c) => <th key={c} className="p-2">{c}</th>)}</tr></thead>
            <tbody>
              {result.data.rows.map((r, i) => (
                <tr key={i} className="border-b last:border-0">{result.data.columns.map((c) => <td key={c} className="p-2">{String(r[c] ?? "")}</td>)}</tr>
              ))}
            </tbody>
          </table>
          {result.data.rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">Cube table empty or not built yet — use “Build cube”.</p>}
        </div>
      ) : (
        <p className="text-sm text-destructive">{result && !result.ok ? result.error.message : "Cube query unavailable (build the cube first)."}</p>
      )}
    </section>
  );
}

export default function CubePage(props: Parameters<typeof CubePageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CubePageContent {...props} />
    </Suspense>
  );
}
