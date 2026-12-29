import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import {
  ConvertForm, DecisionForm, EquivalencyAssessForm, EquivalencyProposeForm, EteeapReviewButtons,
  PanelAppointForm, PanelDeliberationForm, RecordAssessmentForm, ScheduleAssessmentForm, WithdrawButton,
} from "@/components/continuing/forms";

const TABS = ["Application", "Portfolio", "Assessments", "Equivalency", "Panel", "Decision", "Audit"] as const;

async function EteeapApplicationDetailPageContent({ params, searchParams }: PageProps<"/eteeap/applications/[id]">) {
  await requireRole("CE_ADMINISTRATOR", "FACULTY", "ADMIN");
  const { id } = await params;
  const sp = await searchParams;
  const tab = typeof sp?.tab === "string" ? sp.tab : "Application";
  const app = await prisma.eTEEAPApplication.findUnique({
    where: { id },
    include: {
      targetCurriculum: true,
      assessments: { orderBy: { assessmentDate: "asc" } },
      equivalencyEntries: { orderBy: { createdAt: "asc" }, include: { subject: { select: { code: true, title: true, units: true } } } },
      panelDeliberations: { orderBy: { deliberationDate: "desc" } },
      decisionRecord: true,
    },
  });
  if (!app) return <p className="text-sm text-destructive">ETEEAP application not found.</p>;
  const [assessors, subjects] = await Promise.all([
    prisma.faculty.findMany({ where: { isActive: true, isEteeapAssessor: true }, orderBy: { lastName: "asc" }, take: 100, select: { id: true, firstName: true, lastName: true } }).catch(() => []),
    prisma.subject.findMany({ where: { isActive: true }, orderBy: { code: "asc" }, take: 500, select: { id: true, code: true, title: true, units: true } }).catch(() => []),
  ]);
  const panelIds = (app.assessmentPanelIdsJson as string[] | null) ?? [];
  const audits = await prisma.auditLog.findMany({
    where: { entity: { in: ["ETEEAPApplication", "ETEEAPAssessment", "ETEEAPEquivalencyEntry", "ETEEAPDecision", "ETEEAPPanelDeliberation"] }, entityId: { in: [app.id, ...app.assessments.map((a) => a.id), ...app.equivalencyEntries.map((e) => e.id)] } },
    orderBy: { createdAt: "desc" },
    take: 100,
  }).catch(() => []);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{app.applicantName}</h1>
        <Badge variant="outline">{app.applicationNumber}</Badge>
        <Badge>{app.status.replace(/_/g, " ")}</Badge>
        {app.decisionRecord && <Badge variant="secondary">{app.decisionRecord.decision.replace(/_/g, " ")}</Badge>}
        <WithdrawButton applicationId={app.id} />
      </div>
      <nav className="flex flex-wrap gap-2 text-sm">
        {TABS.map((t) => (
          <Link key={t} href={`/eteeap/applications/${app.id}?tab=${encodeURIComponent(t)}`} className={tab === t ? "font-semibold underline" : "underline"}>{t}</Link>
        ))}
      </nav>

      {tab === "Application" && (
        <div className="space-y-3">
          <div className="grid gap-2 rounded-md border p-4 text-sm sm:grid-cols-2">
            <p><strong>Email:</strong> {app.applicantEmail}</p>
            <p><strong>Phone:</strong> {app.applicantPhone ?? "—"}</p>
            <p><strong>Target:</strong> {app.targetProgram} ({app.targetCurriculum.program} {app.targetCurriculum.version})</p>
            <p><strong>Work:</strong> {app.currentJobTitle} @ {app.currentEmployer} — {app.yearsOfWorkExperience} years</p>
            <p className="sm:col-span-2"><strong>Prior learning:</strong> {app.priorLearningSummary}</p>
            <p><strong>Prior education:</strong></p>
            <pre className="whitespace-pre-wrap text-xs">{JSON.stringify(app.priorEducationJson, null, 2)}</pre>
            {app.professionalCertificationsJson ? (<><p><strong>Certifications:</strong></p><pre className="whitespace-pre-wrap text-xs">{JSON.stringify(app.professionalCertificationsJson, null, 2)}</pre></>) : null}
            <p><strong>Submitted:</strong> {app.submittedAt.toISOString().slice(0, 10)}</p>
            {app.convertedStudentId && <p><strong>Converted Student ID:</strong> {app.convertedStudentId}</p>}
          </div>
          <EteeapReviewButtons applicationId={app.id} />
        </div>
      )}

      {tab === "Portfolio" && (
        <div className="space-y-2 text-sm">
          {app.portfolioBlobUrl ? <a className="underline" href={app.portfolioBlobUrl} target="_blank" rel="noreferrer">Compiled evidence portfolio</a> : <p className="text-muted-foreground">No portfolio uploaded yet.</p>}
          <p className="text-muted-foreground">Evidence items per equivalency entry are listed under the Equivalency tab.</p>
        </div>
      )}

      {tab === "Assessments" && (
        <div className="space-y-3">
          <PanelAppointForm applicationId={app.id} assessors={assessors.map((a) => ({ id: a.id, label: `${a.lastName}, ${a.firstName}` }))} />
          <ScheduleAssessmentForm applicationId={app.id} assessors={assessors.map((a) => ({ id: a.id, label: `${a.lastName}, ${a.firstName}` }))} />
          {app.assessments.map((a) => (
            <div key={a.id} className="space-y-2 rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{a.assessmentType.replace(/_/g, " ")}</span>
                <Badge variant={a.result === "PASSED" || a.result === "RECOMMENDED_FOR_EQUIVALENCY" ? "default" : "secondary"}>{a.result}</Badge>
                <span className="text-muted-foreground">{a.assessmentDate.toISOString().slice(0, 16).replace("T", " ")} · {a.mode}</span>
              </div>
              <p className="text-muted-foreground">{a.assessmentNotes}</p>
              {a.result === "PENDING" && <RecordAssessmentForm assessmentId={a.id} />}
            </div>
          ))}
          {app.assessments.length === 0 && <p className="text-sm text-muted-foreground">No assessments scheduled.</p>}
        </div>
      )}

      {tab === "Equivalency" && (
        <div className="space-y-3">
          <EquivalencyProposeForm applicationId={app.id} subjects={subjects.map((s) => ({ id: s.id, label: `${s.code} — ${s.title} (${s.units}u)` }))} />
          {app.equivalencyEntries.map((e) => (
            <div key={e.id} className="space-y-2 rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{e.subject ? `${e.subject.code} — ${e.subject.title}` : e.equivalencyDescription}</span>
                <Badge variant={e.assessmentResult === "APPROVED" ? "default" : e.assessmentResult === "PENDING" ? "secondary" : "outline"}>{e.assessmentResult.replace(/_/g, " ")}</Badge>
                <span className="text-muted-foreground">{e.priorLearningSource} · {e.creditUnits ?? "—"} units{e.hoursCompleted ? ` · ${e.hoursCompleted}h` : ""}{e.gradeEquivalent ? ` · grade ${e.gradeEquivalent}` : ""}</span>
              </div>
              <p className="text-muted-foreground">{e.equivalencyDescription}</p>
              {e.assessmentNotes && <p className="text-muted-foreground">Notes: {e.assessmentNotes}</p>}
              {e.assessmentResult === "PENDING" && <EquivalencyAssessForm entryId={e.id} />}
            </div>
          ))}
          {app.equivalencyEntries.length === 0 && <p className="text-sm text-muted-foreground">No equivalency entries proposed.</p>}
        </div>
      )}

      {tab === "Panel" && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Appointed panel: {panelIds.length ? `${panelIds.length} member(s)` : "none appointed yet"}.</p>
          <PanelDeliberationForm applicationId={app.id} panel={panelIds} />
          {app.panelDeliberations.map((d) => (
            <div key={d.id} className="rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{d.decision.replace(/_/g, " ")}</span>
                <span className="text-muted-foreground">{d.deliberationDate.toISOString().slice(0, 10)} · approved {d.approvedCredits} · rejected {d.rejectedCredits} · pending {d.pendingCredits}</span>
                {d.minutesBlobUrl && <a className="underline" href={d.minutesBlobUrl} target="_blank" rel="noreferrer">Minutes</a>}
              </div>
              <p className="text-muted-foreground">{d.deliberationsNotes}</p>
            </div>
          ))}
        </div>
      )}

      {tab === "Decision" && (
        <div className="space-y-3">
          {app.decisionRecord ? (
            <div className="space-y-2 rounded-md border p-4 text-sm">
              <p><strong>Decision:</strong> {app.decisionRecord.decision.replace(/_/g, " ")}</p>
              <p>Approved credits: {app.decisionRecord.approvedCredits} · Remaining: {app.decisionRecord.remainingCredits}</p>
              {app.decisionRecord.conditions && <p>Conditions: {app.decisionRecord.conditions}</p>}
              <p className="text-muted-foreground">{app.decisionRecord.decisionNotes}</p>
              {app.decisionRecord.officialLetterBlobUrl && <a className="underline" href={app.decisionRecord.officialLetterBlobUrl} target="_blank" rel="noreferrer">Decision letter (signed PDF)</a>}
              {!app.convertedStudentId && <ConvertForm applicationId={app.id} />}
              {app.convertedStudentId && <p className="text-muted-foreground">Converted to Student {app.convertedStudentId}.</p>}
            </div>
          ) : (
            <DecisionForm applicationId={app.id} />
          )}
        </div>
      )}

      {tab === "Audit" && (
        <div className="space-y-2">
          {audits.map((a) => (
            <div key={a.id} className="rounded-md border p-2 font-mono text-xs">
              {a.createdAt.toISOString()} · {a.action} · {a.entity} · actor {a.userId ?? "system/public"}
            </div>
          ))}
          {audits.length === 0 && <p className="text-sm text-muted-foreground">No audit rows for this application yet.</p>}
        </div>
      )}
    </section>
  );
}

export default function EteeapApplicationDetailPage(props: Parameters<typeof EteeapApplicationDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <EteeapApplicationDetailPageContent {...props} />
    </Suspense>
  );
}
