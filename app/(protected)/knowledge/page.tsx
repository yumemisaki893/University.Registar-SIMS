import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";

async function KnowledgeDashboardPageContent() {
  await requireRole("KNOWLEDGE_MANAGER", "ADMIN", "RESEARCH_DIRECTOR", "EXTENSION_DIRECTOR", "ICT_SENIOR", "FACULTY", "STUDENT");
  const now = new Date();
  const [articles, pending, policies, docsDue] = await Promise.all([
    prisma.knowledgeArticle.count({ where: { status: "PUBLISHED" } }).catch(() => 0),
    prisma.knowledgeArticle.count({ where: { status: "UNDER_REVIEW" } }).catch(() => 0),
    prisma.policyDocument.count({ where: { status: "ACTIVE" } }).catch(() => 0),
    prisma.documentControlRecord.count({ where: { isObsolete: false, nextReviewDate: { lte: new Date(now.getTime() + 30 * 86400000), gte: now } } }).catch(() => 0),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Knowledge Management</h1>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[["Published articles", articles], ["Pending review", pending], ["Active policies", policies], ["Controlled docs due ≤30d", docsDue]].map(([label, value]) => (
          <div key={label as string} className="rounded-md border p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="text-3xl font-semibold">{value}</p></div>
        ))}
      </div>
      <nav className="flex flex-wrap gap-3 text-sm underline">
        <Link href="/knowledge/articles">Articles</Link><Link href="/knowledge/policies">Policies</Link><Link href="/knowledge/document-control">Document control</Link><Link href="/knowledge-base">Public knowledge base</Link><Link href="/policies">Public policies</Link>
      </nav>
    </section>
  );
}

export default function KnowledgeDashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <KnowledgeDashboardPageContent />
    </Suspense>
  );
}
