import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { TemplateWizard } from "@/components/admin/template-wizard";

async function NewTemplatePageContent() {
  await requireRole("ADMIN");
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">New ID Template</h1>
      <TemplateWizard />
    </section>
  );
}

export default function NewTemplatePage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <NewTemplatePageContent />
    </Suspense>
  );
}
