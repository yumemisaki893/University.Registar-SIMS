import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { ChedPrepareForm } from "@/components/enterprise/forms";

async function NewChedSubmissionPageContent() {
  await requireRole("ADMIN", "REGISTRAR_DIRECTOR", "REGISTRAR");
  const [terms, campuses] = await Promise.all([
    prisma.term.findMany({ orderBy: { startDate: "desc" }, take: 50, select: { id: true, code: true } }).catch(() => []),
    prisma.institutionCampus.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">New CHED Submission</h1>
      <p className="text-sm text-muted-foreground">Runs the Phase 3 extractor, canonicalizes + SHA-256 digests + Ed25519-signs the payload, and queues it. Submit from the submission detail page (or download the package for manual portal upload).</p>
      <ChedPrepareForm terms={terms} campuses={campuses} />
    </section>
  );
}

export default function NewChedSubmissionPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <NewChedSubmissionPageContent />
    </Suspense>
  );
}
