import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function PublicPoliciesPageContent({ searchParams }: PageProps<"/policies">) {
  const sp = await searchParams;
  const q = typeof sp?.q === "string" ? sp.q.trim() : "";
  const policies = await prisma.policyDocument.findMany({
    where: { status: "ACTIVE", ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" as const } }, { content: { contains: q, mode: "insensitive" as const } }] } : {}) },
    orderBy: { effectiveDate: "desc" }, take: 100,
  }).catch(() => []);
  return (
    <main className="mx-auto w-full max-w-5xl space-y-4 p-6">
      <h1 className="text-2xl font-semibold">Institutional Policies</h1>
      <form method="get" className="flex gap-2">
        <input name="q" defaultValue={q} placeholder="Search policies…" className="h-9 flex-1 rounded-md border border-input bg-transparent px-3 text-sm" />
        <button className="h-9 rounded-md bg-primary px-4 text-sm text-primary-foreground" type="submit">Search</button>
      </form>
      <div className="space-y-2">
        {policies.map((p) => (
          <article key={p.id} className="rounded-md border p-4">
            <p className="flex flex-wrap items-center gap-2"><span className="font-medium">{p.title}</span><Badge variant="outline">{p.documentNumber}</Badge><Badge variant="secondary">{String(p.category).replace(/_/g, " ")}</Badge></p>
            <p className="mt-1 text-xs text-muted-foreground">Effective {p.effectiveDate.toISOString().slice(0, 10)} · Approved by {p.approvingBody}{p.resolutionNumber ? ` (${p.resolutionNumber})` : ""}</p>
            {p.summary && <p className="mt-2 text-sm">{p.summary}</p>}
            {p.fullTextBlobUrl && <p className="mt-1 text-sm"><a className="underline" href={p.fullTextBlobUrl} target="_blank" rel="noreferrer">Full-text PDF</a></p>}
          </article>
        ))}
        {policies.length === 0 && <p className="text-sm text-muted-foreground">No active policies match.</p>}
      </div>
    </main>
  );
}

export default function PublicPoliciesPage(props: Parameters<typeof PublicPoliciesPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <PublicPoliciesPageContent {...props} />
    </Suspense>
  );
}
