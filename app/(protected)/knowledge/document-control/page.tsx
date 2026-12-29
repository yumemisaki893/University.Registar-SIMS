import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { DocumentControlActions, DocumentControlForm } from "@/components/research/forms2";

async function DocumentControlPageContent() {
  await requireRole("KNOWLEDGE_MANAGER", "ADMIN", "RESEARCH_DIRECTOR", "ICT_SENIOR");
  const [records, departments] = await Promise.all([
    prisma.documentControlRecord.findMany({ orderBy: { createdAt: "desc" }, take: 100 }).catch(() => []),
    prisma.department.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Document Control Register</h1>
      <DocumentControlForm departments={departments} />
      <div className="space-y-2">
        {records.map((r) => (
          <div key={r.id} className="space-y-1 rounded-md border p-3 text-sm">
            <p className="flex flex-wrap items-center gap-2"><span className="font-medium">{r.title}</span><Badge variant="outline">{String(r.documentType).replace(/_/g, " ")} v{r.version}</Badge>{r.isObsolete ? <Badge variant="destructive">OBSOLETE</Badge> : <Badge>Current</Badge>}<span className="text-muted-foreground">eff. {r.effectiveDate.toISOString().slice(0, 10)}{r.nextReviewDate ? ` · next review ${r.nextReviewDate.toISOString().slice(0, 10)}` : ""}</span></p>
            {r.changeSummary && <p className="text-muted-foreground">{r.changeSummary}</p>}
            {!r.isObsolete && <DocumentControlActions id={r.id} />}
          </div>
        ))}
        {records.length === 0 && <p className="text-sm text-muted-foreground">No controlled documents yet.</p>}
      </div>
    </section>
  );
}

export default function DocumentControlPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <DocumentControlPageContent />
    </Suspense>
  );
}
