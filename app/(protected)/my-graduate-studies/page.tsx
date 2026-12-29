import { Suspense } from "react";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ProposalForm, PublicationForm, ThesisCopiesForm } from "@/components/phase13/forms";

async function MyGraduateStudiesPageContent() {
  const actor = await requireUser();
  const me = actor.role === "STUDENT"
    ? await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } })
    : null;
  const studentId = me?.linkedStudentId ?? null;
  if (!studentId) return <p className="text-sm text-muted-foreground">No linked student record.</p>;
  const gs = await prisma.graduateStudent.findUnique({
    where: { studentId },
    include: {
      graduateProgram: { select: { code: true, name: true } },
      adviser: { select: { firstName: true, lastName: true } },
      proposals: { orderBy: { version: "desc" } },
      theses: { orderBy: { createdAt: "desc" }, take: 5 },
      defenseSchedules: { orderBy: { scheduledAt: "desc" }, take: 10 },
      publications: { orderBy: { publicationDate: "desc" } },
    },
  }).catch(() => null);
  if (!gs) return <p className="text-sm text-muted-foreground">You are not enrolled in a graduate program yet.</p>;
  const stages = ["NOT_STARTED", "PROPOSAL_DRAFT", "PROPOSAL_DEFENDED", "PROPOSAL_APPROVED", "DATA_COLLECTION", "DATA_ANALYSIS", "WRITING", "PRE_DEFENSE", "FINAL_DEFENSE", "REVISIONS_FINAL", "SUBMITTED_FOR_BINDING", "PUBLISHED", "COMPLETED"];
  const stageIdx = stages.indexOf(gs.thesisStage);
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">My Graduate Studies</h1>
        <Badge variant="outline">{gs.graduateProgram.code}</Badge>
        <Badge>{gs.thesisStage.replace(/_/g, " ")}</Badge>
        {gs.adviser && <span className="text-sm text-muted-foreground">Adviser: {gs.adviser.lastName}, {gs.adviser.firstName}</span>}
      </div>
      <div>
        <div className="h-3 overflow-hidden rounded bg-muted" role="progressbar" aria-valuenow={stageIdx} aria-valuemin={0} aria-valuemax={stages.length - 1} aria-label="Thesis progress">
          <div className="h-full bg-primary" style={{ width: `${Math.round(((stageIdx + 1) / stages.length) * 100)}%` }} />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">Stage {stageIdx + 1} of {stages.length} · Comprehensive exam: {gs.comprehensiveExamStatus}</p>
      </div>
      <div className="space-y-3">
        <h2 className="font-semibold">Proposals</h2>
        <ProposalForm graduateStudentId={gs.id} />
        {gs.proposals.map((p) => (
          <div key={p.id} className="rounded-md border p-3 text-sm">
            <span className="font-medium">v{p.version}: {p.title}</span> <Badge variant={p.status === "APPROVED" ? "default" : "secondary"}>{p.status}</Badge>
            {p.reviewNotes && <p className="text-xs text-muted-foreground">Review: {p.reviewNotes}</p>}
          </div>
        ))}
      </div>
      {gs.theses[0] && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Thesis: {gs.theses[0].title}</p>
          <p className="text-muted-foreground">Status {gs.theses[0].status.replace(/_/g, " ")} · Bound {gs.theses[0].boundCopiesSubmitted}/{gs.theses[0].boundCopiesRequired} · Digital {gs.theses[0].digitalCopiesSubmitted}/1</p>
          <ThesisCopiesForm thesisId={gs.theses[0].id} />
        </div>
      )}
      {gs.defenseSchedules.length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Defenses</p>
          {gs.defenseSchedules.map((d) => (
            <p key={d.id} className="border-b py-1 last:border-0">{d.defenseType} — {d.scheduledAt.toISOString().slice(0, 16).replace("T", " ")} ({d.status}{d.outcome ? ` · ${d.outcome}` : ""})</p>
          ))}
        </div>
      )}
      <div className="space-y-2">
        <h2 className="font-semibold">Publications</h2>
        <PublicationForm graduateStudentId={gs.id} />
        {gs.publications.map((p) => (
          <p key={p.id} className="text-sm">{p.title} — <Badge variant="outline">{p.status}</Badge></p>
        ))}
      </div>
    </section>
  );
}

export default function MyGraduateStudiesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyGraduateStudiesPageContent />
    </Suspense>
  );
}
