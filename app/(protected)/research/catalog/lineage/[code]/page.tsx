import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function DatasetLineagePageContent({ params }: PageProps<"/research/catalog/lineage/[code]">) {
  await requireRole("INSTITUTIONAL_RESEARCHER", "ADMIN", "REGISTRAR_DIRECTOR", "ICT_SENIOR", "DEPARTMENT_HEAD", "DEPARTMENT_ADMIN");
  const { code } = await params;
  const dataset = await prisma.dataDataset.findUnique({
    where: { code },
    include: {
      domain: { select: { code: true } },
      lineageEdges: { include: { targetDataset: { select: { code: true } } } },
      downstreamEdges: { include: { sourceDataset: { select: { code: true } } } },
    },
  }).catch(() => null);
  if (!dataset) return <p className="text-sm text-destructive">Dataset not found: {code}</p>;
  const sources = dataset.downstreamEdges; // incoming edges: their sourceDataset feeds this dataset
  const targets = dataset.lineageEdges; // outgoing edges: this dataset feeds their targetDataset
  const nodes = [
    ...sources.map((e) => e.sourceDataset.code),
    dataset.code,
    ...targets.map((e) => e.targetDataset.code),
  ];
  const unique = [...new Set(nodes)];
  const col = (i: number, n: number) => `${(i + 0.5) * (100 / Math.max(1, n))}%`;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{dataset.code}</h1>
        <Badge variant="outline">{dataset.domain.code}</Badge>
        <Badge>{dataset.classification}</Badge>
        <Link className="text-sm underline" href="/research/catalog">← Catalog</Link>
      </div>
      <div className="rounded-md border p-4">
        <svg viewBox="0 0 100 30" className="h-44 w-full" role="img" aria-label={`Lineage graph for ${dataset.code}`}>
          {sources.map((e, i) => (
            <line key={`s-${e.id}`} x1={col(i, Math.max(1, sources.length))} y1="8" x2="50" y2="15" stroke="currentColor" strokeWidth="0.3" />
          ))}
          {targets.map((e, i) => (
            <line key={`t-${e.id}`} x1="50" y1="15" x2={col(i, Math.max(1, targets.length))} y2="22" stroke="currentColor" strokeWidth="0.3" />
          ))}
          {sources.map((e, i) => (
            <g key={`sn-${e.id}`}>
              <rect x={Number(col(i, Math.max(1, sources.length)).replace("%", "")) - 9} y="4" width="18" height="5" rx="1" fill="none" stroke="currentColor" strokeWidth="0.4" />
              <text x={col(i, Math.max(1, sources.length))} y="7.5" textAnchor="middle" fontSize="2.2" fill="currentColor">{e.sourceDataset.code.slice(0, 18)}</text>
            </g>
          ))}
          <rect x="38" y="12.5" width="24" height="5" rx="1" fill="currentColor" opacity="0.18" stroke="currentColor" strokeWidth="0.5" />
          <text x="50" y="16" textAnchor="middle" fontSize="2.4" fill="currentColor">{dataset.code}</text>
          {targets.map((e, i) => (
            <g key={`tn-${e.id}`}>
              <rect x={Number(col(i, Math.max(1, targets.length)).replace("%", "")) - 9} y="21" width="18" height="5" rx="1" fill="none" stroke="currentColor" strokeWidth="0.4" />
              <text x={col(i, Math.max(1, targets.length))} y="24.5" textAnchor="middle" fontSize="2.2" fill="currentColor">{e.targetDataset.code.slice(0, 18)}</text>
            </g>
          ))}
        </svg>
        <p className="text-xs text-muted-foreground">{unique.length} nodes · {sources.length} upstream · {targets.length} downstream (deterministic SVG layout, no chart dependency)</p>
      </div>
      <div className="grid gap-2 text-sm sm:grid-cols-2">
        <div className="rounded-md border p-3">
          <h2 className="font-semibold">Upstream sources</h2>
          {sources.map((e) => <p key={e.id}>{e.sourceDataset.code}{e.transformation ? <span className="text-muted-foreground"> — {e.transformation}</span> : ""}</p>)}
          {sources.length === 0 && <p className="text-muted-foreground">None recorded.</p>}
        </div>
        <div className="rounded-md border p-3">
          <h2 className="font-semibold">Downstream targets</h2>
          {targets.map((e) => <p key={e.id}>{e.targetDataset.code}</p>)}
          {targets.length === 0 && <p className="text-muted-foreground">None recorded.</p>}
        </div>
      </div>
    </section>
  );
}

export default function DatasetLineagePage(props: Parameters<typeof DatasetLineagePageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <DatasetLineagePageContent {...props} />
    </Suspense>
  );
}
