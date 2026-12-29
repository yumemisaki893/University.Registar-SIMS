import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { EvidenceLibraryUpload, LinkEvidenceForm, UnlinkButton } from "@/components/qa/forms";

async function EvidenceLibraryPageContent({ searchParams }: PageProps<"/admin/evidence">) {
  const user = await requireRole("ADMIN", "QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "INSTITUTIONAL_RESEARCHER", "REGISTRAR");
  const sp = await searchParams;
  const category = typeof sp?.category === "string" ? sp.category : undefined;
  const q = typeof sp?.q === "string" ? sp.q : undefined;
  const isQA = user.role === "ADMIN" || user.role === "QUALITY_ASSURANCE_OFFICER";

  const [items, requirements, reviews, revisions, ciCycles] = await Promise.all([
    prisma.evidenceLibraryItem.findMany({
      where: {
        isArchived: false,
        ...(category ? { category } : {}),
        ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" as const } }, { description: { contains: q, mode: "insensitive" as const } }] } : {}),
      },
      orderBy: { uploadedAt: "desc" },
      take: 100,
      include: { links: true },
    }).catch(() => []),
    prisma.accreditationCycleRequirement.findMany({
      take: 50,
      include: { requirement: { select: { code: true } }, cycle: { select: { cycleLabel: true } } },
    }).catch(() => []),
    prisma.programReview.findMany({ take: 20, select: { id: true, program: true, academicYear: true } }).catch(() => []),
    prisma.curriculumRevision.findMany({ take: 20, select: { id: true, revisionCode: true } }).catch(() => []),
    prisma.continuousImprovementCycle.findMany({ take: 20, select: { id: true, program: true, academicYear: true } }).catch(() => []),
  ]);

  const targets = [
    ...requirements.map((r) => ({ type: "ACCREDITATION_REQUIREMENT", id: r.id, label: `${r.cycle.cycleLabel}: ${r.requirement.code}` })),
    ...reviews.map((r) => ({ type: "PROGRAM_REVIEW", id: r.id, label: `Review ${r.program} ${r.academicYear}` })),
    ...revisions.map((r) => ({ type: "CURRICULUM_REVISION", id: r.id, label: r.revisionCode })),
    ...ciCycles.map((c) => ({ type: "CI_CYCLE", id: c.id, label: `CI ${c.program} ${c.academicYear}` })),
  ];

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Evidence Library</h1>
      {isQA && <EvidenceLibraryUpload />}
      <form method="get" className="flex flex-wrap items-end gap-2">
        <label className="block space-y-1 text-sm">Search<input name="q" defaultValue={q ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" /></label>
        <label className="block space-y-1 text-sm">Category
          <select name="category" defaultValue={category ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="">All</option>
            {["POLICY", "REPORT", "MINUTES", "CERTIFICATE", "PHOTO", "DATA"].map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Filter</button>
      </form>
      <div className="space-y-2">
        {items.map((item) => {
          const tags = (item.tagsJson as string[] | null) ?? [];
          return (
            <div key={item.id} className="space-y-2 rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <a className="font-medium underline" href={item.blobUrl}>{item.title}</a>
                <Badge variant="outline">{item.category}</Badge>
                {tags.map((t) => <Badge key={t} variant="secondary">{t}</Badge>)}
                <span className="text-xs text-muted-foreground">{item.uploadedAt.toISOString().slice(0, 10)} · {(item.sizeBytes / 1024).toFixed(0)} KB</span>
              </div>
              {item.description && <p className="text-muted-foreground">{item.description}</p>}
              {item.links.length > 0 && (
                <ul className="space-y-1 text-xs">
                  {item.links.map((l) => (
                    <li key={l.id} className="flex items-center gap-2">
                      <span>→ {l.targetType}: {l.targetId.slice(0, 10)}…</span>
                      {isQA && <UnlinkButton linkId={l.id} />}
                    </li>
                  ))}
                </ul>
              )}
              {isQA && targets.length > 0 && <LinkEvidenceForm libraryItemId={item.id} targets={targets} />}
            </div>
          );
        })}
        {items.length === 0 && <p className="text-sm text-muted-foreground">No evidence items yet.</p>}
      </div>
    </section>
  );
}

export default function EvidenceLibraryPage(props: Parameters<typeof EvidenceLibraryPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <EvidenceLibraryPageContent {...props} />
    </Suspense>
  );
}
