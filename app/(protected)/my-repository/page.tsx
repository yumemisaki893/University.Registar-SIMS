import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { RepositorySubmitForm } from "@/components/research/forms2";

async function MyRepositoryPageContent() {
  const actor = await requireUser();
  const [items, projects] = await Promise.all([
    prisma.repositoryItem.findMany({ where: { submittedById: actor.id }, orderBy: { submittedAt: "desc" }, take: 100 }).catch(() => []),
    prisma.researchProject.findMany({ orderBy: { title: "asc" }, take: 100, select: { id: true, title: true, code: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">My Repository Submissions</h1>
      <RepositorySubmitForm projects={projects.map((p) => ({ id: p.id, label: `${p.code} — ${p.title}` }))} />
      <div className="space-y-2">
        {items.map((i) => (
          <div key={i.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{i.title}</span>
            <Badge>{String(i.status).replace(/_/g, " ")}</Badge>
            {i.doi && <Badge variant="outline">DOI {i.doi}</Badge>}
            <span className="text-muted-foreground">{i.submittedAt.toISOString().slice(0, 10)}</span>
            {String(i.status) === "PUBLISHED" && <Link className="underline" href={`/repository/${i.id}`}>Public page</Link>}
          </div>
        ))}
        {items.length === 0 && <p className="text-sm text-muted-foreground">No submissions yet.</p>}
      </div>
    </section>
  );
}

export default function MyRepositoryPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyRepositoryPageContent />
    </Suspense>
  );
}
