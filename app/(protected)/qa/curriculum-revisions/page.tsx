import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { RevisionActions, RevisionForm } from "@/components/qa/forms";
import { getProgramsForChair } from "@/lib/qa/assignments";
import { analyzeRevisionImpact } from "@/lib/qa/curriculum-revision";

async function CurriculumRevisionsPageContent({ searchParams }: PageProps<"/qa/curriculum-revisions">) {
  const user = await requireRole("ADMIN", "QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "REGISTRAR");
  const sp = await searchParams;
  const impactId = typeof sp?.impactId === "string" ? sp.impactId : undefined;
  const faculty = await prisma.faculty.findFirst({ where: { userId: user.id }, select: { id: true } }).catch(() => null);
  const chairPrograms = user.role === "PROGRAM_CHAIR" && faculty ? await getProgramsForChair(faculty.id) : null;

  const [revisions, programs, curricula] = await Promise.all([
    prisma.curriculumRevision.findMany({
      where: chairPrograms ? { program: { in: chairPrograms } } : {},
      orderBy: { initiatedAt: "desc" },
      take: 50,
      include: { currentCurriculum: { select: { version: true } }, proposedCurriculum: { select: { version: true } } },
    }).catch(() => []),
    prisma.student.findMany({ select: { program: true }, distinct: ["program"] }).catch(() => []),
    prisma.curriculum.findMany({
      where: { isActive: true, ...(chairPrograms ? { program: { in: chairPrograms } } : {}) },
      orderBy: { program: "asc" },
      select: { id: true, program: true, version: true },
      take: 100,
    }).catch(() => []),
  ]);
  const impact = impactId ? await analyzeRevisionImpact(impactId).catch(() => null) : null;

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Curriculum Revisions</h1>
      <RevisionForm
        programs={[...new Set(programs.map((p) => p.program))].sort()}
        curricula={curricula.map((c) => ({ id: c.id, label: `${c.program} v${c.version}` }))}
      />
      {impact && (
        <div className="rounded-md border p-3 text-sm" role="status">
          <p className="font-medium">Impact analysis</p>
          <p>Subjects added: {impact.subjectsAdded.join(", ") || "none"} · removed: {impact.subjectsRemoved.join(", ") || "none"}</p>
          <p>Unit changes: {impact.unitChanges.map((u) => `${u.subjectCode} ${u.from}→${u.to}`).join("; ") || "none"}</p>
          <p>Students affected: {impact.studentsAffected} · Graduation impact: {impact.graduationImpact.readyToDeficient} ready→deficient (estimate), {impact.graduationImpact.deficientToReady} deficient→ready</p>
        </div>
      )}
      <div className="space-y-3">
        {revisions.map((r) => (
          <div key={r.id} className="space-y-2 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-medium">{r.revisionCode}</span>
              <Badge>{r.status}</Badge>
              <span>{r.program}: v{r.currentCurriculum.version} → v{r.proposedCurriculum?.version ?? "—"}</span>
              <span className="text-muted-foreground">{r.triggerReason}</span>
              <a className="ml-auto underline" href={`/qa/curriculum-revisions?impactId=${r.id}`}>Impact analysis</a>
            </div>
            <p className="text-xs text-muted-foreground">
              Stakeholders consulted: {((r.stakeholdersConsultedJson as { group?: string }[] | null) ?? []).map((s) => s.group).join(", ") || "none yet"}
              {r.effectiveFrom ? ` · effective ${r.effectiveFrom.toISOString().slice(0, 10)}` : ""}
              {r.cmoMetaJson ? ` · CMO ${String((r.cmoMetaJson as { cmoNumber?: string }).cmoNumber ?? "")}` : ""}
            </p>
            <RevisionActions revisionId={r.id} />
          </div>
        ))}
        {revisions.length === 0 && <p className="text-sm text-muted-foreground">No revisions.</p>}
      </div>
    </section>
  );
}

export default function CurriculumRevisionsPage(props: Parameters<typeof CurriculumRevisionsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CurriculumRevisionsPageContent {...props} />
    </Suspense>
  );
}
