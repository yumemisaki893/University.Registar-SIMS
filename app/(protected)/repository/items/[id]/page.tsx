import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { CitationForm, DoiButtons, RepositoryReviewButtons } from "@/components/research/forms2";

async function RepositoryItemAdminPageContent({ params }: PageProps<"/repository/items/[id]">) {
  await requireRole("REPOSITORY_LIBRARIAN", "RESEARCH_DIRECTOR", "ADMIN");
  const { id } = await params;
  const item = await prisma.repositoryItem.findUnique({ where: { id }, include: { files: true } }).catch(() => null);
  if (!item) return <p className="text-sm text-destructive">Item not found.</p>;
  const authors = item.authorsJson as Array<{ name: string }>;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{item.title}</h1>
        <Badge>{String(item.status).replace(/_/g, " ")}</Badge>
        {item.doi && <Badge variant="outline">DOI {item.doi} ({item.doiStatus})</Badge>}
      </div>
      <RepositoryReviewButtons itemId={item.id} status={String(item.status)} />
      <div className="flex flex-wrap items-center gap-2">
        <DoiButtons itemId={item.id} />
        <CitationForm itemId={item.id} />
      </div>
      <div className="rounded-md border p-4 text-sm">
        <p><strong>Authors:</strong> {authors.map((a) => a.name).join("; ")}</p>
        <p><strong>Access:</strong> {item.accessType}{item.embargoUntil ? ` until ${item.embargoUntil.toISOString().slice(0, 10)}` : ""} · <strong>Format:</strong> {item.fileFormat}</p>
        <p className="text-muted-foreground"><a className="underline" href={item.fileBlobUrl} target="_blank" rel="noreferrer">Primary file</a> · {item.downloads} downloads · {item.citations} citations · OAI: {item.oaiIdentifier ?? "—"}</p>
        {item.reviewerNotes && <p>Reviewer notes: {item.reviewerNotes}</p>}
        {item.abstract && <p className="mt-2">{item.abstract}</p>}
      </div>
    </section>
  );
}

export default function RepositoryItemAdminPage(props: Parameters<typeof RepositoryItemAdminPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <RepositoryItemAdminPageContent {...props} />
    </Suspense>
  );
}
