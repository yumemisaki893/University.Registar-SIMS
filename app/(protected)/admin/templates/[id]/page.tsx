import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { TemplateActions, RevokeIdButton } from "@/components/admin/template-actions";

async function TemplateDetailPageContent({ params }: PageProps<"/admin/templates/[id]">) {
  await requireRole("ADMIN");
  const { id } = await params;
  const template = await prisma.idTemplate.findUnique({ where: { id } });
  if (!template) return <p className="text-sm text-destructive">Template not found.</p>;
  const generated = await prisma.generatedId.findMany({
    where: { templateId: id },
    orderBy: { createdAt: "desc" },
    take: 25,
    include: { student: { select: { studentId: true, firstName: true, lastName: true } } },
  });
  const mapping = (template.layerMappingJson ?? {}) as Record<string, { layerName: string; fontOverride?: string }>;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{template.name}</h1>
        {template.isDefault && <Badge>default</Badge>}
        {!template.isActive && <Badge variant="destructive">inactive</Badge>}
        <Badge variant="outline">{template.layoutMode}</Badge>
        <span className="ml-auto"><TemplateActions templateId={template.id} isDefault={template.isDefault} isActive={template.isActive} /></span>
      </div>

      {template.previewThumbUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={template.previewThumbUrl} alt="Template preview" className="max-h-72 rounded border object-contain" />
      ) : (
        <p className="text-sm text-muted-foreground">No preview thumbnail yet (saved on upload when Blob is configured).</p>
      )}

      <div className="rounded-md border p-4">
        <h2 className="mb-2 font-semibold">Layer mapping (read-only — edit via re-upload/wizard)</h2>
        {Object.keys(mapping).length === 0 ? (
          <p className="text-sm text-muted-foreground">No mapping saved yet.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="p-2">Field</th><th className="p-2">Layer</th><th className="p-2">Font override</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(mapping).map(([field, entry]) => (
                <tr key={field} className="border-b last:border-0">
                  <td className="p-2 font-medium">{field}</td>
                  <td className="p-2">{entry.layerName}</td>
                  <td className="p-2">{entry.fontOverride ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          PSD {(template.psdSizeBytes / 1024).toFixed(0)} KB · cache key {template.psdParsedCacheKey.slice(0, 12)}… ·{" "}
          {template.cardMaskLayerName ? `mask: ${template.cardMaskLayerName}` : "no mask"}
        </p>
      </div>

      <div className="rounded-md border p-4">
        <h2 className="mb-2 font-semibold">Generated IDs ({generated.length})</h2>
        <div className="space-y-1 text-sm">
          {generated.map((g) => (
            <div key={g.id} className="flex flex-wrap items-center gap-2 border-b py-1 last:border-0">
              <span>{g.student.lastName}, {g.student.firstName} ({g.student.studentId})</span>
              <span className="text-muted-foreground">{g.createdAt.toISOString().slice(0, 10)}</span>
              {g.revokedAt ? <Badge variant="destructive">revoked</Badge> : <Badge variant="outline">active</Badge>}
              <a className="underline" href={g.frontPngBlobUrl} target="_blank" rel="noreferrer">front</a>
              {g.snapshotBlobUrl && <a className="underline" href={g.snapshotBlobUrl} target="_blank" rel="noreferrer">snapshot</a>}
              {!g.revokedAt && <RevokeIdButton generatedId={g.id} />}
            </div>
          ))}
          {generated.length === 0 && <p className="text-muted-foreground">None generated yet.</p>}
        </div>
      </div>
    </section>
  );
}

export default function TemplateDetailPage(props: Parameters<typeof TemplateDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <TemplateDetailPageContent {...props} />
    </Suspense>
  );
}
