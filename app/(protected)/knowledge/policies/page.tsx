import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { PolicyActions, PolicyForm } from "@/components/research/forms2";

async function KnowledgePoliciesPageContent() {
  await requireRole("KNOWLEDGE_MANAGER", "ADMIN", "RESEARCH_DIRECTOR", "EXTENSION_DIRECTOR", "ICT_SENIOR", "FACULTY", "STUDENT");
  const policies = await prisma.policyDocument.findMany({ orderBy: { effectiveDate: "desc" }, take: 100 }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Policy Documents</h1>
      <PolicyForm />
      <div className="space-y-2">
        {policies.map((p) => (
          <div key={p.id} className="space-y-1 rounded-md border p-3 text-sm">
            <p className="flex flex-wrap items-center gap-2"><span className="font-medium">{p.title}</span><Badge variant="outline">{p.code} · {p.documentNumber}</Badge><Badge>{String(p.status).replace(/_/g, " ")}</Badge><span className="text-muted-foreground">eff. {p.effectiveDate.toISOString().slice(0, 10)} · {p.approvingBody}{p.resolutionNumber ? ` · ${p.resolutionNumber}` : ""}</span></p>
            {p.summary && <p className="text-muted-foreground">{p.summary}</p>}
            <PolicyActions id={p.id} />
          </div>
        ))}
        {policies.length === 0 && <p className="text-sm text-muted-foreground">No policies yet.</p>}
      </div>
    </section>
  );
}

export default function KnowledgePoliciesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <KnowledgePoliciesPageContent />
    </Suspense>
  );
}
