import { Suspense } from "react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function PublicRepositoryPageContent({ searchParams }: PageProps<"/repository">) {
  const sp = await searchParams;
  const q = typeof sp?.q === "string" ? sp.q.trim() : "";
  const type = typeof sp?.type === "string" ? sp.type : "";
  const items = await prisma.repositoryItem.findMany({
    where: {
      status: "PUBLISHED",
      ...(type ? { itemType: type as never } : {}),
      ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" as const } }, { abstract: { contains: q, mode: "insensitive" as const } }] } : {}),
    },
    orderBy: { publishedAt: "desc" }, take: 100,
  }).catch(() => []);
  return (
    <main className="mx-auto w-full max-w-5xl space-y-4 p-6">
      <header>
        <h1 className="text-2xl font-semibold">Institutional Repository</h1>
        <p className="text-sm text-muted-foreground">Public research outputs. OAI-PMH endpoint: <code>/api/oai-pmh</code></p>
      </header>
      <form method="get" className="flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Search title or abstract…" className="h-9 flex-1 rounded-md border border-input bg-transparent px-3 text-sm" />
        <select name="type" defaultValue={type} className="h-9 rounded-md border border-input bg-transparent px-2 text-sm">
          <option value="">All types</option>
          {["ARTICLE_PREPRINT", "ARTICLE_POSTPRINT", "CONFERENCE_PAPER", "THESIS", "DISSERTATION", "TECHNICAL_REPORT", "DATASET", "SOFTWARE", "MULTIMEDIA", "BOOK", "BOOK_CHAPTER", "PATENT", "OTHER"].map((t) => <option key={t}>{t}</option>)}
        </select>
        <button className="h-9 rounded-md bg-primary px-4 text-sm text-primary-foreground" type="submit">Search</button>
      </form>
      <div className="space-y-2">
        {items.map((i) => (
          <Link key={i.id} href={`/repository/${i.id}`} className="block rounded-md border p-4">
            <p className="font-medium">{i.title}</p>
            <p className="mt-1 flex flex-wrap gap-2">
              <Badge variant="outline">{i.itemType.replace(/_/g, " ")}</Badge>
              <Badge variant={i.accessType === "OPEN_ACCESS" ? "default" : "secondary"}>{i.accessType.replace(/_/g, " ")}</Badge>
              {i.doi && <Badge variant="secondary">DOI {i.doi}</Badge>}
              <span className="text-xs text-muted-foreground">{i.publicationDate.toISOString().slice(0, 10)} · {i.downloads} downloads · {i.citations} citations</span>
            </p>
            {i.abstract && <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{i.abstract}</p>}
          </Link>
        ))}
        {items.length === 0 && <p className="text-sm text-muted-foreground">No published items match.</p>}
      </div>
    </main>
  );
}

export default function PublicRepositoryPage(props: Parameters<typeof PublicRepositoryPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <PublicRepositoryPageContent {...props} />
    </Suspense>
  );
}
