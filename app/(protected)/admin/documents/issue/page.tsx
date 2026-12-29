import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { IssueDocumentClient, type DocTemplateOption } from "@/components/documents/issue-client";
import type { DocumentLayerMapping } from "@/lib/id/types";

async function IssueDocumentPageContent() {
  await requireRole("ADMIN", "REGISTRAR");
  const templates = await prisma.documentTemplate.findMany({
    where: { isActive: true },
    orderBy: { createdAt: "desc" },
  });
  const opts: DocTemplateOption[] = templates.map((t) => ({
    id: t.id,
    name: t.name,
    kind: t.kind,
    psdBlobUrl: t.psdBlobUrl,
    layoutMode: t.layoutMode,
    layerMappingJson: (t.layerMappingJson ?? {}) as DocumentLayerMapping,
    pageCount: t.pageCount,
    pageWidthPx: t.pageWidthPx,
    pageHeightPx: t.pageHeightPx,
  }));
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Issue Document</h1>
      <IssueDocumentClient templates={opts} initialStudent={null} canPickStudent />
    </section>
  );
}

export default function IssueDocumentPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IssueDocumentPageContent />
    </Suspense>
  );
}
