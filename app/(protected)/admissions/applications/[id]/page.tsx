import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ForbiddenBoundary } from "@/components/layout/forbidden";
import { computeApplicationCompleteness } from "@/lib/admissions/application";
import { computeDecisionEligibility } from "@/lib/admissions/decisions";
import {
  ConvertActions, DecisionForm, DocumentVerifyActions, EducationVerifyButton,
  InterviewActions, InterviewResultForm, InterviewScheduleForm, OfferActions, PreCreateForms, RecordFeeForm,
} from "@/components/admissions/officer-forms";

const TABS = ["Profile", "Education", "Guardians", "Documents", "Exam", "Interview", "Decision", "Offer", "Conversion", "Audit"] as const;

async function ApplicationDetailPageContent({ params, searchParams }: PageProps<"/admissions/applications/[id]">) {
  const user = await requireRole("ADMIN", "ADMISSIONS_OFFICER", "ADMISSIONS_EVALUATOR", "REGISTRAR");
  const { id } = await params;
  const sp = await searchParams;
  const tabParam = typeof sp?.tab === "string" ? sp.tab : "Profile";
  const tab = (TABS as readonly string[]).includes(tabParam) ? tabParam : "Profile";

  const app = await prisma.application.findUnique({
    where: { id },
    include: {
      applicant: { include: { guardians: true, educationHistory: true } },
      cycle: true,
      documents: { orderBy: { documentCode: "asc" } },
      examSchedules: { include: { exam: true } },
      examScores: { include: { exam: true } },
      interviews: { orderBy: { scheduledAt: "desc" } },
      decisions: { orderBy: { decidedAt: "desc" } },
      offer: true,
      waitlistEntry: true,
      conversion: true,
    },
  });
  if (!app) return <p className="text-sm text-destructive">Application not found.</p>;
  if (user.role === "ADMISSIONS_EVALUATOR") {
    const assigned = app.interviews.some((i) => ((i.interviewerIdsJson as string[]) ?? []).includes(user.id));
    if (!assigned) return <ForbiddenBoundary forbidden error={new Error("Evaluators see only applications assigned to them.")} />;
  }

  const [completeness, eligibility, auditRows, interviewers, scholarships] = await Promise.all([
    computeApplicationCompleteness(app.id).catch(() => null),
    tab === "Decision" ? computeDecisionEligibility(app.id).catch(() => null) : Promise.resolve(null),
    tab === "Audit"
      ? prisma.auditLog.findMany({
          where: { OR: [{ entityId: app.id }, { entityId: { in: app.documents.map((d) => d.id) } }, { entityId: app.offer?.id ?? "__none__" }] },
          orderBy: { createdAt: "desc" }, take: 100,
        }).catch(() => [])
      : Promise.resolve([]),
    tab === "Interview"
      ? prisma.user.findMany({ where: { role: { in: ["ADMISSIONS_EVALUATOR", "ADMISSIONS_OFFICER", "ADMIN"] } }, select: { id: true, name: true, email: true, role: true } }).catch(() => [])
      : Promise.resolve([]),
    tab === "Conversion"
      ? prisma.scholarship.findMany({ where: { isActive: true }, select: { id: true, code: true } }).catch(() => [])
      : Promise.resolve([]),
  ]);

  const a = app.applicant;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{app.applicationNumber}</h1>
        <Badge>{app.status.replace(/_/g, " ")}</Badge>
        <Badge variant="outline">{app.applicantType}</Badge>
        <span className="text-muted-foreground">{a.lastName}, {a.firstName} · {app.program} · {app.cycle.code}</span>
        {app.waitlistEntry && !app.waitlistEntry.removedAt && !app.waitlistEntry.promotedAt && <Badge variant="secondary">Waitlist #{app.waitlistEntry.position}</Badge>}
      </div>

      <nav aria-label="Application sections" className="flex flex-wrap gap-1">
        {TABS.map((t) => (
          <Link key={t} href={`/admissions/applications/${app.id}?tab=${t}`} className={`rounded-md border px-3 py-1.5 text-sm ${t === tab ? "bg-primary text-primary-foreground" : "hover:bg-accent"}`} aria-current={t === tab ? "page" : undefined}>
            {t}
          </Link>
        ))}
      </nav>

      {tab === "Profile" && (
        <div className="grid gap-3 rounded-md border p-4 text-sm sm:grid-cols-2">
          <Detail label="Email" value={a.email} />
          <Detail label="Date of birth" value={a.dateOfBirth.toISOString().slice(0, 10)} />
          <Detail label="Gender" value={a.gender} />
          <Detail label="Mobile" value={a.mobileNumber ?? "—"} />
          <Detail label="LRN" value={a.lrn ?? "—"} />
          <Detail label="Nationality" value={a.nationality} />
          <Detail label="Address" value={[a.address, a.city, a.province, a.region].filter(Boolean).join(", ")} />
          <Detail label="Program / Year" value={`${app.program} · Year ${app.yearLevel}`} />
          <Detail label="Submitted" value={app.submittedAt?.toISOString().slice(0, 16).replace("T", " ") ?? "—"} />
          <Detail label="Withdrawn" value={app.withdrawnAt ? `${app.withdrawnAt.toISOString().slice(0, 10)} — ${app.withdrawalReason ?? ""}` : "—"} />
          {completeness && <Detail label="Completeness" value={`${completeness.completed}/${completeness.total} required docs`} />}
        </div>
      )}

      {tab === "Education" && (
        <div className="space-y-2">
          {a.educationHistory.map((e) => (
            <div key={e.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
              <span className="font-medium">{e.institutionName}</span>
              <Badge variant="outline">{e.level}</Badge>
              <span className="text-muted-foreground">{e.programCompleted}{e.yearGraduated ? ` · ${e.yearGraduated}` : ""}{e.generalAverage ? ` · avg ${e.generalAverage}` : ""}{e.honors ? ` · ${e.honors}` : ""}</span>
              {e.verified ? <Badge>verified</Badge> : <Badge variant="secondary">unverified</Badge>}
              <span className="ml-auto"><EducationVerifyButton educationId={e.id} verified={e.verified} /></span>
              {e.verificationNote && <p className="w-full text-xs text-muted-foreground">{e.verificationNote}</p>}
            </div>
          ))}
          {a.educationHistory.length === 0 && <p className="text-sm text-muted-foreground">No education history recorded.</p>}
        </div>
      )}

      {tab === "Guardians" && (
        <div className="space-y-2">
          {a.guardians.map((g) => (
            <div key={g.id} className="rounded-md border p-3 text-sm">
              <span className="font-medium">{g.firstName} {g.lastName}</span> — {g.relationship}
              {g.isPrimary && <Badge className="ml-2">primary</Badge>}
              <p className="text-muted-foreground">{g.email}{g.phone ? ` · ${g.phone}` : ""}{g.address ? ` · ${g.address}` : ""}</p>
            </div>
          ))}
          {a.guardians.length === 0 && <p className="text-sm text-muted-foreground">No guardians recorded.</p>}
        </div>
      )}

      {tab === "Documents" && completeness && (
        <div className="space-y-3">
          <div className="space-y-2">
            {app.documents.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
                <span className="font-medium">{d.label}</span>
                <Badge variant={d.requirementStatus === "VERIFIED" ? "default" : d.requirementStatus === "REJECTED" ? "destructive" : "secondary"}>{d.requirementStatus}</Badge>
                {d.blobUrl && <a className="underline" href={d.blobUrl} target="_blank" rel="noreferrer">View upload</a>}
                <span className="text-xs text-muted-foreground">{d.uploadedAt ? `uploaded ${d.uploadedAt.toISOString().slice(0, 10)}` : ""}{d.rejectionReason ? ` · rejected: ${d.rejectionReason}` : ""}</span>
                <span className="ml-auto"><DocumentVerifyActions documentId={d.id} /></span>
              </div>
            ))}
          </div>
          <div className="rounded-md border p-3">
            <p className="mb-2 text-sm font-medium">Record fee payment (officer-verified)</p>
            <RecordFeeForm applicationId={app.id} />
          </div>
        </div>
      )}

      {tab === "Exam" && (
        <div className="space-y-2">
          {app.examSchedules.map((s) => (
            <div key={s.id} className="rounded-md border p-3 text-sm">
              <p className="font-medium">{s.exam.name} — seat {s.seatNumber ?? "TBA"}{s.room ? ` · ${s.room}` : ""}</p>
              <p className="text-muted-foreground">{s.exam.examDate.toISOString().slice(0, 10)} · {s.exam.venue} · attended: {s.attended === null ? "—" : s.attended ? "yes" : "no"}</p>
            </div>
          ))}
          {app.examScores.map((s) => (
            <div key={s.id} className="rounded-md border p-3 text-sm">
              <p className="font-medium">Score — {s.exam.name}</p>
              <p className="text-muted-foreground">
                Verbal {s.verbalScore ?? "—"} · Quantitative {s.quantitativeScore ?? "—"} · Science {s.scienceScore ?? "—"} · Reading {s.readingScore ?? "—"} ·{" "}
                <b>Total {s.totalScore}</b> (passing {s.exam.passingScore}) {s.releasedAt ? "" : "· unreleased"}
              </p>
            </div>
          ))}
          {app.examSchedules.length === 0 && app.examScores.length === 0 && <p className="text-sm text-muted-foreground">No exam activity yet.</p>}
        </div>
      )}

      {tab === "Interview" && (
        <div className="space-y-3">
          {app.interviews.map((iv) => (
            <div key={iv.id} className="rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{iv.scheduledAt.toISOString().slice(0, 16).replace("T", " ")}</span>
                <Badge>{iv.status}</Badge>
                {iv.recommendation && <Badge variant="secondary">{iv.recommendation}</Badge>}
                {iv.overallScore !== null && <Badge variant="outline">overall {iv.overallScore}</Badge>}
                <span className="ml-auto"><InterviewActions interviewId={iv.id} /></span>
              </div>
              <p className="text-muted-foreground">{iv.mode} · {iv.durationMinutes} min{iv.venue ? ` · ${iv.venue}` : ""}{iv.notes ? ` · ${iv.notes}` : ""}</p>
              <InterviewResultForm interviewId={iv.id} />
            </div>
          ))}
          <InterviewScheduleForm applicationId={app.id} interviewers={interviewers.map((i) => ({ id: i.id, name: i.name ?? i.email, role: i.role }))} />
        </div>
      )}

      {tab === "Decision" && (
        <div className="space-y-3">
          {eligibility && (
            <div className="rounded-md border p-3 text-sm" role="status">
              <p className="font-medium">Eligibility: {eligibility.readyForDecision ? "ready for decision" : "not ready"}</p>
              {eligibility.blockers.map((b) => <p key={b} className="text-destructive">• {b}</p>)}
              <p className="text-muted-foreground">
                Quota remaining: {eligibility.quotaRemaining} · Score threshold met: {eligibility.scoreThresholdMet ? "yes" : "no"}
                {eligibility.recommendedDecision ? ` · Recommended: ${eligibility.recommendedDecision}` : ""}
                {eligibility.interviewRecommendation ? ` · Interview: ${eligibility.interviewRecommendation}` : ""}
              </p>
            </div>
          )}
          {app.decisions.map((d) => (
            <div key={d.id} className={`rounded-md border p-3 text-sm ${d.revokedAt ? "opacity-60" : ""}`}>
              <Badge variant={d.decision === "ADMIT" || d.decision === "CONDITIONAL_ADMIT" ? "default" : d.decision === "REJECT" ? "destructive" : "secondary"}>{d.decision}</Badge>
              <span className="ml-2 text-muted-foreground">{d.decidedAt.toISOString().slice(0, 10)}{d.revokedAt ? " · REVOKED" : ""}</span>
              <p className="mt-1">{d.rationale}</p>
              {d.conditions && <p className="text-xs">Conditions: {d.conditions}</p>}
            </div>
          ))}
          <DecisionForm applicationId={app.id} />
        </div>
      )}

      {tab === "Offer" && (
        <div className="space-y-3">
          {app.offer ? (
            <div className="rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{app.offer.offerNumber}</span>
                {app.offer.acceptedAt && <Badge>accepted {app.offer.acceptedAt.toISOString().slice(0, 10)}</Badge>}
                {app.offer.declinedAt && <Badge variant="destructive">declined</Badge>}
                {app.offer.revokedAt && <Badge variant="destructive">revoked</Badge>}
                {!app.offer.acceptedAt && !app.offer.declinedAt && !app.offer.revokedAt && app.offer.expiresAt < new Date() && <Badge variant="secondary">expired</Badge>}
                <span className="text-muted-foreground">expires {app.offer.expiresAt.toISOString().slice(0, 10)}{app.offer.reservationFeeAmount ? ` · reservation PHP ${app.offer.reservationFeeAmount.toFixed(2)}${app.offer.reservationPaidAt ? " (paid)" : ""}` : ""}</span>
                <span className="ml-auto"><OfferActions applicationId={app.id} offerId={app.offer.id} offersExpired={app.offer.expiresAt < new Date()} /></span>
              </div>
              <p className="mt-2 space-x-3">
                {app.offer.offerLetterBlobUrl && <a className="underline" href={app.offer.offerLetterBlobUrl}>Offer letter</a>}
                {app.offer.acceptanceFormBlobUrl && <a className="underline" href={app.offer.acceptanceFormBlobUrl}>Acceptance form</a>}
                {app.offer.reservationSlipBlobUrl && <a className="underline" href={app.offer.reservationSlipBlobUrl}>Reservation slip</a>}
              </p>
            </div>
          ) : (
            <OfferActions applicationId={app.id} />
          )}
        </div>
      )}

      {tab === "Conversion" && (
        <div className="space-y-3">
          {app.conversion ? (
            <div className="rounded-md border p-3 text-sm">
              <p>Converted <Badge>{app.conversion.studentId}</Badge> on {app.conversion.convertedAt.toISOString().slice(0, 10)}{app.conversion.reversedAt ? " · REVERSED" : ""}</p>
              <p className="mt-1"><Link className="underline" href={`/students/${app.conversion.studentId}`}>Open student record</Link></p>
              {!app.conversion.reversedAt && <div className="mt-2"><ConvertActions applicationId={app.id} conversionId={app.conversion.id} /></div>}
            </div>
          ) : app.status === "OFFER_ACCEPTED" ? (
            <div className="space-y-3 rounded-md border p-3">
              <p className="text-sm font-medium">Ready to convert — prepare first, then run the transaction:</p>
              <ConvertActions applicationId={app.id} />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Conversion requires status OFFER_ACCEPTED (currently {app.status}).</p>
          )}
          <div className="rounded-md border p-3">
            <h3 className="mb-2 text-sm font-semibold">Pre-conversion artifacts (migrated on convert)</h3>
            <PreCreateForms applicationId={app.id} scholarships={scholarships} />
          </div>
        </div>
      )}

      {tab === "Audit" && (
        <div className="space-y-1">
          {auditRows.map((r) => (
            <div key={r.id} className="rounded-md border p-2 text-xs">
              <span className="font-mono">{r.action}</span> · {r.entity} · {r.createdAt.toISOString().slice(0, 16).replace("T", " ")}
              <span className="text-muted-foreground"> · actor {r.userId ?? "applicant/system"}</span>
            </div>
          ))}
          {auditRows.length === 0 && <p className="text-sm text-muted-foreground">No audit rows for this application yet.</p>}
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

export default function ApplicationDetailPage(props: Parameters<typeof ApplicationDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ApplicationDetailPageContent {...props} />
    </Suspense>
  );
}
