import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function PublicKnowledgeBasePageContent({ searchParams }: PageProps<"/knowledge-base">) {
  const sp = await searchParams;
  const q = typeof sp?.q === "string" ? sp.q.trim() : "";
  const articles = await prisma.knowledgeArticle.findMany({
    where: { visibility: "PUBLIC", status: "PUBLISHED", ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" as const } }, { content: { contains: q, mode: "insensitive" as const } }, { summary: { contains: q, mode: "insensitive" as const } }] } : {}) },
    orderBy: { updatedAt: "desc" }, take: 100,
  }).catch(() => []);
  return (
    <main className="mx-auto w-full max-w-5xl space-y-4 p-6">
      <h1 className="text-2xl font-semibold">Knowledge Base</h1>
      <p className="text-sm text-muted-foreground">Public institutional guidance.</p>
      <form method="get" className="flex gap-2">
        <input name="q" defaultValue={q} placeholder="Search…" className="h-9 flex-1 rounded-md border border-input bg-transparent px-3 text-sm" />
        <button className="h-9 rounded-md bg-primary px-4 text-sm text-primary-foreground" type="submit">Search</button>
      </form>
      <div className="space-y-2">
        {articles.map((a) => (
          <article key={a.id} className="rounded-md border p-4">
            <p className="flex flex-wrap items-center gap-2"><span className="font-medium">{a.title}</span><Badge variant="outline">{String(a.category).replace(/_/g, " ")}</Badge><span className="text-xs text-muted-foreground">{a.helpfulCount} helpful</span></p>
            {a.summary && <p className="mt-1 text-sm text-muted-foreground">{a.summary}</p>}
            <div className="prose-sm mt-2 text-sm" dangerouslySetInnerHTML={{ __html: a.content }} />
          </article>
        ))}
        {articles.length === 0 && <p className="text-sm text-muted-foreground">No public articles match.</p>}
      </div>
    </main>
  );
}

export default function PublicKnowledgeBasePage(props: Parameters<typeof PublicKnowledgeBasePageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <PublicKnowledgeBasePageContent {...props} />
    </Suspense>
  );
}
