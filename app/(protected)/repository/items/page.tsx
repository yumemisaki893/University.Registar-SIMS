import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { RepositorySubmitForm } from "@/components/research/forms2";

async function RepositoryAdminPageContent() {
  await requireRole("REPOSITORY_LIBRARIAN", "RESEARCH_DIRECTOR", "ADMIN");
  const [items, projects] = await Promise.all([
    prisma.repositoryItem.findMany({ orderBy: { submittedAt: "desc" }, take: 100 }).catch(() => []),
    prisma.researchProject.findMany({ orderBy: { title: "asc" }, take: 100, select: { id: true, title: true, code: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Repository — Review Queue</h1>
      <RepositorySubmitForm projects={projects.map((p) => ({ id: p.id, label: `${p.code} — ${p.title}` }))} />
      <div className="space-y-2">
        {items.map((i) => (
          <Link key={i.id} href={`/repository/items/${i.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{i.title}</span>
            <Badge variant="outline">{i.itemType.replace(/_/g, " ")}</Badge>
            <Badge>{String(i.status).replace(/_/g, " ")}</Badge>
            {i.doi && <Badge variant="secondary">DOI {i.doi}</Badge>}
            <span className="text-muted-foreground">{i.submittedAt.toISOString().slice(0, 10)} · {i.downloads} downloads</span>
          </Link>
        ))}
        {items.length === 0 && <p className="text-sm text-muted-foreground">No items yet.</p>}
      </div>
    </section>
  );
}

export default function RepositoryAdminPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <RepositoryAdminPageContent />
    </Suspense>
  );
}
