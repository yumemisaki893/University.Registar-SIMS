import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ForbiddenBoundary } from "@/components/layout/forbidden";
import { ArchiveEvidenceButton, LinkReportForm, RequirementRow, SelfStudyActions } from "@/components/qa/forms";
import { assertProgramAccessForCurrentUser } from "@/lib/qa/assignments";

async function AccreditationDetailPageContent({ params }: PageProps<"/admin/accreditation/[id]">) {
  const user = await requireRole("ADMIN", "QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "REGISTRAR");
  const { id } = await params;
  const cycle = await prisma.accreditationCycle.findUnique({
    where: { id },
    include: {
      body: true,
      selfStudy: true,
      requirements: {
        include: {
          requirement: { include: { standard: true } },
          evidence: { where: { isArchived: false }, orderBy: { version: "desc" }, include: { supersededBy: { select: { id: true } } } },
        },
        orderBy: { requirement: { standard: { orderIndex: "asc" } } },
      },
    },
  });
  if (!cycle) return <p className="text-sm text-destructive">Cycle not found.</p>;
  try {
    await assertProgramAccessForCurrentUser(cycle.program);
  } catch (err) {
    return <ForbiddenBoundary forbidden error={err instanceof Error ? err : new Error("Forbidden")} />;
  }
  const isQA = user.role === "ADMIN" || user.role === "QUALITY_ASSURANCE_OFFICER";
  const assignees = await prisma.user.findMany({
    where: { role: { in: ["QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "FACULTY", "ADMIN", "REGISTRAR"] } },
    select: { id: true, name: true, email: true },
    take: 200,
  }).catch(() => []);
  const done = cycle.requirements.filter((r) => r.status === "READY_FOR_REVIEW" || r.status === "REVIEWED").length;
  const libraryLinks = cycle.requirements.length
    ? await prisma.evidenceLink.findMany({
        where: { targetType: "ACCREDITATION_REQUIREMENT", targetId: { in: cycle.requirements.map((r) => r.id) } },
        include: { libraryItem: { select: { title: true, blobUrl: true } } },
      }).catch(() => [])
    : [];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{cycle.cycleLabel}</h1>
        <Badge>{cycle.status.replace(/_/g, " ")}</Badge>
        <Badge variant="outline">{cycle.body.code}</Badge>
        <span className="text-muted-foreground">{cycle.program ?? "Institutional"} · {done}/{cycle.requirements.length} ready</span>
        <span className="ml-auto">
          <Link className="text-sm underline" href="/admin/evidence">Evidence library</Link>
        </span>
      </div>
      {cycle.visitAt && (
        <p className="text-sm text-muted-foreground">
          Visit: {cycle.visitAt.toISOString().slice(0, 10)}{cycle.visitEndAt ? ` → ${cycle.visitEndAt.toISOString().slice(0, 10)}` : ""}
          {/* eslint-disable-next-line react-hooks/purity -- server component, visit countdown */}
          {" "}({Math.max(0, Math.ceil((cycle.visitAt.getTime() - Date.now()) / 86400000))} days away)
          {cycle.targetSubmissionAt ? ` · submission target ${cycle.targetSubmissionAt.toISOString().slice(0, 10)}` : ""}
        </p>
      )}
      {isQA && <SelfStudyActions cycleId={cycle.id} />}
      {cycle.selfStudy?.pdfBlobUrl && (
        <p className="text-sm"><a className="underline" href={cycle.selfStudy.pdfBlobUrl}>Download self-study PDF</a> <span className="text-muted-foreground">(generated {cycle.selfStudy.pdfGeneratedAt?.toISOString().slice(0, 16).replace("T", " ")})</span></p>
      )}
      {libraryLinks.length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Library-linked evidence</p>
          {libraryLinks.map((l) => (
            <p key={l.id}><a className="underline" href={l.libraryItem.blobUrl}>{l.libraryItem.title}</a> <span className="text-muted-foreground">→ requirement {l.targetId.slice(0, 8)}…</span></p>
          ))}
        </div>
      )}

      <div className="space-y-3">
        {cycle.requirements.map((r) => (
          <div key={r.id} className="space-y-2 rounded-md border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{r.requirement.standard.code}</Badge>
              <span className="font-mono text-sm">{r.requirement.code}</span>
              {!r.requirement.required && <Badge variant="secondary">optional</Badge>}
              <Badge variant={r.status === "READY_FOR_REVIEW" || r.status === "REVIEWED" ? "default" : r.status === "DEFICIENT" ? "destructive" : "secondary"}>{r.status}</Badge>
              {r.dueAt && <span className="text-xs text-muted-foreground">due {r.dueAt.toISOString().slice(0, 10)}</span>}
            </div>
            <p className="text-sm">{r.requirement.statement}</p>
            {r.reviewerNote && <p className="text-xs text-muted-foreground">Reviewer: {r.reviewerNote}</p>}
            {r.evidence.length > 0 && (
              <ul className="space-y-1 text-sm">
                {r.evidence.map((ev) => (
                  <li key={ev.id} className="flex flex-wrap items-center gap-2">
                    {ev.blobUrl
                      ? <a className="underline" href={ev.blobUrl}>{ev.title}</a>
                      : <span className="font-medium">{ev.title}</span>}
                    <Badge variant="outline">v{ev.version} · {ev.sourceType}</Badge>
                    {ev.sourceReference && <span className="font-mono text-xs text-muted-foreground">{ev.sourceReference}</span>}
                    <span className="text-xs text-muted-foreground">{ev.uploadedAt.toISOString().slice(0, 10)}</span>
                    {isQA && <ArchiveEvidenceButton evidenceId={ev.id} />}
                    {ev.sourceType === "SYSTEM_GENERATED" && (
                      <span className="text-xs text-muted-foreground">(live report — regenerated on view; not a snapshot)</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <RequirementRow cycleRequirementId={r.id} assignees={assignees.map((a) => ({ id: a.id, name: a.name ?? a.email }))} />
            <LinkReportForm cycleRequirementId={r.id} />
          </div>
        ))}
        {cycle.requirements.length === 0 && <p className="text-sm text-muted-foreground">No requirements instantiated for this cycle.</p>}
      </div>
    </section>
  );
}

export default function AccreditationDetailPage(props: Parameters<typeof AccreditationDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AccreditationDetailPageContent {...props} />
    </Suspense>
  );
}
