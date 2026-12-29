import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import {
  AssignAdviserButton, CompExamButtons, DefenseOutcomeButtons, DefenseScheduleForm,
  ProposalForm, ProposalReviewButtons, PublicationForm, ResidencyExtensionButton,
  ThesisActions, ThesisCopiesForm, ThesisCreateForm, VerifyPublicationButton,
} from "@/components/phase13/forms";

async function GraduateStudentDetailPageContent({ params, searchParams }: PageProps<"/grad-studies/students/[id]">) {
  await requireRole("ADMIN", "GRADUATE_STUDIES_DIRECTOR", "THESIS_ADVISOR", "REGISTRAR", "STUDENT");
  const { id } = await params;
  const sp = await searchParams;
  const tab = typeof sp?.tab === "string" ? sp.tab : "Overview";
  const gs = await prisma.graduateStudent.findUnique({
    where: { id },
    include: {
      student: { select: { studentId: true, firstName: true, lastName: true } },
      graduateProgram: true,
      adviser: { select: { firstName: true, lastName: true } },
      proposals: { orderBy: { version: "desc" } },
      theses: { orderBy: { createdAt: "desc" }, include: { defenseSchedules: true, panelMembers: true } },
      defenseSchedules: { orderBy: { scheduledAt: "desc" } },
      publications: { orderBy: { publicationDate: "desc" } },
    },
  });
  if (!gs) return <p className="text-sm text-destructive">Graduate student not found.</p>;
  const panel = await prisma.faculty.findMany({
    where: { isActive: true, isThesisAdvisor: true }, orderBy: { lastName: "asc" }, take: 100,
    select: { id: true, firstName: true, lastName: true },
  }).catch(() => []);
  const TABS = ["Overview", "Comprehensive Exam", "Proposals", "Thesis", "Defenses", "Publications", "Residency"] as const;
  const thesis = gs.theses[0];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{gs.student.lastName}, {gs.student.firstName} ({gs.student.studentId})</h1>
        <Badge variant="outline">{gs.graduateProgram.code}</Badge>
        <Badge>{gs.thesisStage.replace(/_/g, " ")}</Badge>
        {gs.adviser && <span className="text-muted-foreground">Adviser: {gs.adviser.lastName}</span>}
      </div>
      <nav aria-label="Graduate student sections" className="flex flex-wrap gap-1">
        {TABS.map((t) => (
          <a key={t} href={`/grad-studies/students/${id}?tab=${encodeURIComponent(t)}`} className={`rounded-md border px-3 py-1.5 text-sm ${t === tab ? "bg-primary text-primary-foreground" : "hover:bg-accent"}`}>{t}</a>
        ))}
      </nav>
      <AssignAdviserButton graduateStudentId={gs.id} faculty={panel.map((f) => ({ id: f.id, label: `${f.lastName}, ${f.firstName}` }))} />

      {tab === "Overview" && (
        <div className="grid gap-3 rounded-md border p-4 text-sm sm:grid-cols-2">
          <Detail label="Program" value={`${gs.graduateProgram.code} — ${gs.graduateProgram.name}`} />
          <Detail label="Track" value={gs.track ?? "—"} />
          <Detail label="Thesis stage" value={gs.thesisStage.replace(/_/g, " ")} />
          <Detail label="Expected graduation" value={gs.expectedGraduationAt?.toISOString().slice(0, 10) ?? "—"} />
          <Detail label="Residency expires" value={gs.residencyExpiresAt?.toISOString().slice(0, 10) ?? "—"} />
          <Detail label="Publication requirement" value={gs.graduateProgram.publicationRequirement ?? "none"} />
        </div>
      )}

      {tab === "Comprehensive Exam" && (
        <div className="space-y-2 rounded-md border p-3 text-sm">
          <p>Status: <Badge>{gs.comprehensiveExamStatus}</Badge>{gs.comprehensiveExamDate ? ` · ${gs.comprehensiveExamDate.toISOString().slice(0, 10)}` : ""}{gs.comprehensiveExamResult ? ` · ${gs.comprehensiveExamResult}` : ""}</p>
          <CompExamButtons graduateStudentId={gs.id} />
        </div>
      )}

      {tab === "Proposals" && (
        <div className="space-y-3">
          <ProposalForm graduateStudentId={gs.id} />
          {gs.proposals.map((p) => (
            <div key={p.id} className="space-y-1 rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">v{p.version}: {p.title}</span>
                <Badge variant={p.status === "APPROVED" ? "default" : p.status === "REJECTED" ? "destructive" : "secondary"}>{p.status}</Badge>
              </div>
              <p className="text-muted-foreground">{p.abstract.slice(0, 220)}…</p>
              {p.reviewNotes && <p className="text-xs">Review: {p.reviewNotes}</p>}
              <ProposalReviewButtons proposalId={p.id} />
            </div>
          ))}
          {gs.proposals.length === 0 && <p className="text-sm text-muted-foreground">No proposals yet.</p>}
        </div>
      )}

      {tab === "Thesis" && thesis && (
        <div className="space-y-3 rounded-md border p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{thesis.title}</span>
            <Badge>{thesis.status.replace(/_/g, " ")}</Badge>
            {thesis.finalGrade && <Badge variant="outline">grade {thesis.finalGrade}</Badge>}
          </div>
          <p className="text-muted-foreground">{thesis.abstract.slice(0, 300)}…</p>
          <p>Bound copies: {thesis.boundCopiesSubmitted}/{thesis.boundCopiesRequired} · Digital: {thesis.digitalCopiesSubmitted}/1{thesis.embargoUntil ? ` · Embargo until ${thesis.embargoUntil.toISOString().slice(0, 10)}` : ""}</p>
          <ThesisCopiesForm thesisId={thesis.id} />
          <ThesisActions thesisId={thesis.id} status={thesis.status} />
          {thesis.panelMembers.length > 0 && (
            <p className="text-xs text-muted-foreground">Panel: {thesis.panelMembers.map((m) => `${m.role}`).join(", ")}</p>
          )}
        </div>
      )}
      {tab === "Thesis" && !thesis && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">No thesis record yet — create one from an approved proposal (Director).</p>
          <ThesisCreateForm graduateStudentId={gs.id} />
        </div>
      )}

      {tab === "Defenses" && (
        <div className="space-y-3">
          <DefenseScheduleForm graduateStudentId={gs.id} thesisId={thesis?.id} panel={panel.map((f) => ({ id: f.id, label: `${f.lastName}, ${f.firstName}` }))} />
          {gs.defenseSchedules.map((d) => (
            <div key={d.id} className="space-y-1 rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{d.defenseType}</Badge>
                <span className="font-medium">{d.scheduledAt.toISOString().slice(0, 16).replace("T", " ")}</span>
                <Badge variant={d.status === "COMPLETED" ? "default" : "secondary"}>{d.status}</Badge>
                {d.outcome && <Badge variant={d.outcome === "FAILED" ? "destructive" : "default"}>{d.outcome}</Badge>}
              </div>
              <p className="text-muted-foreground">{d.titleAtTime} · {d.mode}{d.venue ? ` · ${d.venue}` : ""}</p>
              {d.status === "SCHEDULED" && <DefenseOutcomeButtons defenseId={d.id} />}
            </div>
          ))}
          {gs.defenseSchedules.length === 0 && <p className="text-sm text-muted-foreground">No defenses scheduled.</p>}
        </div>
      )}

      {tab === "Publications" && (
        <div className="space-y-3">
          <PublicationForm graduateStudentId={gs.id} />
          {gs.publications.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
              <span className="font-medium">{p.title}</span>
              <Badge variant="outline">{p.venueType}</Badge>
              <Badge variant={p.status === "PUBLISHED" ? "default" : "secondary"}>{p.status}</Badge>
              <span className="text-muted-foreground">{p.venue}{p.doi ? ` · ${p.doi}` : ""}</span>
              {p.status !== "PUBLISHED" && <span className="ml-auto"><VerifyPublicationButton publicationId={p.id} /></span>}
            </div>
          ))}
          {gs.publications.length === 0 && <p className="text-sm text-muted-foreground">No publications recorded.</p>}
        </div>
      )}

      {tab === "Residency" && (
        <div className="space-y-2 rounded-md border p-3 text-sm">
          <p>Residency expires: <span className="font-medium">{gs.residencyExpiresAt?.toISOString().slice(0, 10) ?? "—"}</span></p>
          {gs.residencyExpiresAt && gs.residencyExpiresAt < new Date() && <Badge variant="destructive">expired — extension required</Badge>}
          <ResidencyExtensionButton graduateStudentId={gs.id} />
          {Array.isArray(gs.extensionsJson) && (gs.extensionsJson as { reason?: string }[]).map((x, i) => (
            <p key={i} className="text-xs text-muted-foreground">Extension: {x.reason}</p>
          ))}
        </div>
      )}
    </section>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="font-medium">{value}</p>
    </div>
  );
}

export default function GraduateStudentDetailPage(props: Parameters<typeof GraduateStudentDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <GraduateStudentDetailPageContent {...props} />
    </Suspense>
  );
}
