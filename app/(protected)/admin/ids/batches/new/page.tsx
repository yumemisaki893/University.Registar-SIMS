import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { CreateBatchForm } from "@/components/admin/create-batch-form";

async function NewBatchPageContent() {
  await requireRole("ADMIN");
  const [templates, terms] = await Promise.all([
    prisma.idTemplate.findMany({ where: { isActive: true }, orderBy: { createdAt: "desc" }, select: { id: true, name: true, isDefault: true } }),
    prisma.term.findMany({ orderBy: { startDate: "desc" }, select: { id: true, code: true } }),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">New ID Batch</h1>
      <p className="max-w-prose text-sm text-muted-foreground">
        Batches are capped at 500 students — PSD parsing happens in your browser (worker memory is the
        practical limit), so larger cohorts must be split into multiple batches.
      </p>
      <CreateBatchForm templates={templates} terms={terms} />
    </section>
  );
}

export default function NewBatchPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <NewBatchPageContent />
    </Suspense>
  );
}
