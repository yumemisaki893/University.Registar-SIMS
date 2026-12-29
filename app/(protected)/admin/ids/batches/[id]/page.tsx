import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { BatchRunner } from "@/components/admin/batch-runner";
import type { LayerMapping } from "@/lib/id/types";

async function BatchDetailPageContent({ params }: PageProps<"/admin/ids/batches/[id]">) {
  await requireRole("ADMIN", "REGISTRAR");
  const { id } = await params;
  const batch = await prisma.idBatch.findUnique({
    where: { id },
    include: { template: true, items: { orderBy: { createdAt: "asc" }, take: 500 } },
  });
  if (!batch) return <p className="text-sm text-destructive">Batch not found.</p>;
  const template = batch.template;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Batch — {template.name}</h1>
        <Badge variant="outline">{batch.status}</Badge>
        <span className="text-sm text-muted-foreground">
          {batch.completedCount}/{batch.totalCount} completed · {batch.failedCount} failed
        </span>
      </div>
      <BatchRunner
        batchId={batch.id}
        template={{
          id: template.id,
          name: template.name,
          psdBlobUrl: template.psdBlobUrl,
          layoutMode: template.layoutMode,
          cardMaskLayerName: template.cardMaskLayerName,
          layerMappingJson: (template.layerMappingJson ?? {}) as LayerMapping,
          backLayerCount: template.backLayerCount,
        }}
      />
      <div className="rounded-md border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="p-2">Student</th><th className="p-2">Status</th><th className="p-2">Error</th>
            </tr>
          </thead>
          <tbody>
            {batch.items.slice(0, 100).map((i) => (
              <tr key={i.id} className="border-b last:border-0">
                <td className="p-2">{i.studentId.slice(0, 12)}…</td>
                <td className="p-2"><Badge variant="outline">{i.status}</Badge></td>
                <td className="p-2 text-destructive">{i.error ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {batch.items.length > 100 && <p className="p-2 text-xs text-muted-foreground">Showing first 100 of {batch.items.length} items. Progress above is live.</p>}
      </div>
    </section>
  );
}

export default function BatchDetailPage(props: Parameters<typeof BatchDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <BatchDetailPageContent {...props} />
    </Suspense>
  );
}
