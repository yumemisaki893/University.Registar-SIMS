import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { DocumentWizard } from "@/components/documents/doc-wizard";

async function NewDocumentTemplatePageContent() {
  await requireRole("ADMIN");
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">New Document Template</h1>
      <DocumentWizard />
    </section>
  );
}

export default function NewDocumentTemplatePage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <NewDocumentTemplatePageContent />
    </Suspense>
  );
}
