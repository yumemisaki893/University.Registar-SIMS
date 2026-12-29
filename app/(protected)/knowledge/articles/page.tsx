import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { KnowledgeArticleActions, KnowledgeArticleForm } from "@/components/research/forms2";

async function KnowledgeArticlesPageContent() {
  await requireRole("KNOWLEDGE_MANAGER", "ADMIN", "RESEARCH_DIRECTOR", "EXTENSION_DIRECTOR", "ICT_SENIOR", "FACULTY", "STUDENT");
  const [articles, departments] = await Promise.all([
    prisma.knowledgeArticle.findMany({ orderBy: { updatedAt: "desc" }, take: 100 }).catch(() => []),
    prisma.department.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Knowledge Articles</h1>
      <KnowledgeArticleForm departments={departments} />
      <div className="space-y-2">
        {articles.map((a) => (
          <div key={a.id} className="space-y-1 rounded-md border p-3 text-sm">
            <p className="flex flex-wrap items-center gap-2"><span className="font-medium">{a.title}</span><Badge variant="outline">{a.code}</Badge><Badge>{String(a.status).replace(/_/g, " ")}</Badge><Badge variant="secondary">{String(a.visibility).replace(/_/g, " ")}</Badge><span className="text-muted-foreground">{a.helpfulCount} helpful · v{a.version}{a.nextReviewAt ? ` · review ${a.nextReviewAt.toISOString().slice(0, 10)}` : ""}</span></p>
            {a.summary && <p className="text-muted-foreground">{a.summary}</p>}
            <KnowledgeArticleActions id={a.id} status={String(a.status)} />
          </div>
        ))}
        {articles.length === 0 && <p className="text-sm text-muted-foreground">No articles yet.</p>}
      </div>
    </section>
  );
}

export default function KnowledgeArticlesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <KnowledgeArticlesPageContent />
    </Suspense>
  );
}
