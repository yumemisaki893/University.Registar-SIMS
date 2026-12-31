import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { recordDownload } from "@/lib/research/repository";

async function PublicRepositoryItemPageContent({ params }: PageProps<"/repository/[id]">) {
  const { id } = await params;
  const item = await prisma.repositoryItem.findUnique({ where: { id }, include: { files: true } }).catch(() => null);
  if (!item || item.status !== "PUBLISHED") return <main className="p-6"><p className="text-sm text-destructive">Item not found or not published.</p></main>;
  await recordDownload(item.id).catch(() => undefined);
  const authors = item.authorsJson as Array<{ name: string; orcid?: string }>;
  const lic = item.licenseJson as { spdx?: string; url?: string } | null;
  const visibleFiles = item.files.filter((f) => f.accessType !== "CLOSED_ACCESS" && (!f.embargoUntil || f.embargoUntil <= new Date()));
  return (
    <main className="mx-auto w-full max-w-4xl space-y-4 p-6">
      <Link href="/repository" className="inline-flex min-h-11 items-center gap-1 text-sm underline"><ArrowLeft className="size-4" aria-hidden /> Repository search</Link>
      <h1 className="text-2xl font-semibold">{item.title}</h1>
      <p className="text-sm text-muted-foreground">{authors.map((a) => a.name).join("; ")}</p>
      <div className="flex flex-wrap gap-2">
        <Badge variant="outline">{item.itemType.replace(/_/g, " ")}</Badge>
        <Badge>{item.accessType.replace(/_/g, " ")}</Badge>
        {item.doi && <Badge variant="secondary">DOI: {item.doi}</Badge>}
        {lic?.spdx && <Badge variant="secondary">License: {lic.spdx}</Badge>}
        <span className="text-xs text-muted-foreground">Published {item.publicationDate.toISOString().slice(0, 10)} · {item.downloads} downloads · {item.citations} citations</span>
      </div>
      {item.abstract && <p className="text-sm leading-relaxed">{item.abstract}</p>}
      <dl className="grid gap-1 text-sm sm:grid-cols-2">
        <p><strong>Keywords:</strong> {(item.keywordsJson as string[]).join(", ") || "—"}</p>
        <p><strong>Publisher:</strong> {item.publisher ?? item.journalName ?? "—"}</p>
        {item.volume && <p><strong>Volume/Issue/Pages:</strong> {item.volume}/{item.issue} {item.pages}</p>}
        <p><strong>Handle:</strong> {item.handleUrl ?? item.oaiIdentifier ?? "—"}</p>
      </dl>
      <div className="space-y-1">
        <h2 className="font-semibold">Files</h2>
        {visibleFiles.map((f) => (
          <p key={f.id} className="text-sm"><a className="underline" href={f.blobUrl} target="_blank" rel="noreferrer">{f.label}</a> <span className="text-muted-foreground">({f.mimeType}, {Math.round(f.sizeBytes / 1024)} KB)</span></p>
        ))}
        {visibleFiles.length === 0 && <p className="text-sm text-muted-foreground">No openly accessible files (restricted/embargoed).</p>}
      </div>
      <p className="text-xs text-muted-foreground">Cite: {authors.map((a) => a.name).join(", ")}. ({item.publicationDate.getFullYear()}). {item.title}.{item.journalName ? ` ${item.journalName}.` : ""}{item.doi ? ` https://doi.org/${item.doi}` : ""}</p>
    </main>
  );
}

export default function PublicRepositoryItemPage(props: Parameters<typeof PublicRepositoryItemPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <PublicRepositoryItemPageContent {...props} />
    </Suspense>
  );
}
