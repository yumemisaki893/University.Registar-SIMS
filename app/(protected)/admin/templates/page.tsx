import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TemplateActions } from "@/components/admin/template-actions";

async function TemplatesPageContent() {
  await requireRole("ADMIN");
  const templates = await prisma.idTemplate.findMany({ orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] });
  const counts = await prisma.generatedId.groupBy({ by: ["templateId"], _count: { _all: true } });
  const countBy = new Map(counts.map((c) => [c.templateId, c._count._all]));

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">ID Templates</h1>
        <Button asChild><Link href="/admin/templates/new">New template</Link></Button>
      </div>
      <div className="space-y-2">
        {templates.map((t) => (
          <div key={t.id} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
            {t.previewThumbUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={t.previewThumbUrl} alt="" className="h-12 w-20 rounded object-cover" />
            ) : (
              <span className="flex h-12 w-20 items-center justify-center rounded bg-muted text-[10px]">no preview</span>
            )}
            <div className="text-sm">
              <Link className="font-medium underline" href={`/admin/templates/${t.id}`}>{t.name}</Link>
              <p className="text-muted-foreground">
                {t.layoutMode} · {t.frontLayerCount} layers · {countBy.get(t.id) ?? 0} generated
              </p>
            </div>
            {t.isDefault && <Badge>default</Badge>}
            {!t.isActive && <Badge variant="destructive">inactive</Badge>}
            <span className="ml-auto">
              <TemplateActions templateId={t.id} isDefault={t.isDefault} isActive={t.isActive} />
            </span>
          </div>
        ))}
        {templates.length === 0 && <p className="text-sm text-muted-foreground">No templates yet. Upload a PSD to begin.</p>}
      </div>
    </section>
  );
}

export default function TemplatesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <TemplatesPageContent />
    </Suspense>
  );
}
