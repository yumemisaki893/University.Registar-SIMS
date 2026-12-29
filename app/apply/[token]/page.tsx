import { Suspense } from "react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getApplicantByToken } from "@/lib/admissions/session";
import { computeApplicationCompleteness } from "@/lib/admissions/application";
import { getExamScoresForApplicant, registerApplicantForExam } from "@/lib/admissions/exams";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  EducationForm, GuardianForm, DocumentUploadWidget, OfferResponseActions,
  ProfileForm, SubmitWithdrawActions,
} from "@/components/admissions/applicant-forms";
import { getApplicationStatus } from "@/lib/admissions/actions-public";

const TABS = ["Progress", "Profile", "Education", "Guardians", "Documents", "Fee", "Exam", "Interview", "Decision", "Status"] as const;
type Tab = (typeof TABS)[number];

async function ApplicantPortalPageContent({ params, searchParams }: PageProps<"/apply/[token]">) {
  const { token } = await params;
  const sp = await searchParams;
  const tabParam = typeof sp?.tab === "string" ? sp.tab : "Progress";
  const tab: Tab = (TABS as readonly string[]).includes(tabParam) ? (tabParam as Tab) : "Progress";

  const applicant = await getApplicantByToken(token);
  if (!applicant) {
    return (
      <main className="mx-auto max-w-md space-y-3 p-6 py-16 text-center">
        <h1 className="text-xl font-semibold">Invalid application link</h1>
        <p className="text-sm text-muted-foreground">This link is not valid. Use the link from your email or start a new application.</p>
        <p className="text-sm"><Link className="underline" href="/apply/start">Start application</Link></p>
      </main>
    );
  }

  const apps = await prisma.application.findMany({
    where: { applicantId: applicant.id },
    orderBy: { createdAt: "desc" },
    include: {
      cycle: true, documents: true,
      offer: true,
      examSchedules: { include: { exam: true } },
      interviews: { orderBy: { scheduledAt: "desc" } },
      decisions: { orderBy: { decidedAt: "desc" }, take: 1 },
    },
  });
  const app = apps[0];
  const statusRes = await getApplicationStatus(token);
  const publicStatus = statusRes.ok ? (statusRes.data as { applications: Record<string, unknown>[] }).applications : [];
  const myStatus = publicStatus[0];

  const completeness = app ? await computeApplicationCompleteness(app.id).catch(() => null) : null;
  const examScores = await getExamScoresForApplicant(token).catch(() => null);

  return (
    <main className="mx-auto max-w-4xl space-y-4 p-6 py-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Applicant Portal</h1>
        <p className="text-sm text-muted-foreground">
          {applicant.firstName} {applicant.lastName} · {applicant.email}
          {app ? <> · <span className="font-medium">{app.applicationNumber}</span> · {app.program}</> : null}
        </p>
        {app && <Badge>{app.status.replace(/_/g, " ")}</Badge>}
      </header>

      <nav aria-label="Portal sections" className="flex flex-wrap gap-1">
        {TABS.map((t) => (
          <Link
            key={t}
            href={`/apply/${token}?tab=${t}`}
            className={`rounded-md border px-3 py-1.5 text-sm ${t === tab ? "bg-primary text-primary-foreground" : "hover:bg-accent"}`}
            aria-current={t === tab ? "page" : undefined}
          >
            {t}
          </Link>
        ))}
      </nav>

      {!app ? (
        <p className="text-sm text-muted-foreground">No application yet — complete your profile to begin.</p>
      ) : (
        <>
          {tab === "Progress" && (
            <section className="space-y-3" aria-label="Progress">
              <div className="rounded-md border p-4">
                <p className="font-medium">Next step</p>
                <p className="text-sm text-muted-foreground">{String(myStatus?.nextStep ?? "")}</p>
                {completeness && (
                  <>
                    <div className="mt-3 h-3 overflow-hidden rounded bg-muted" role="progressbar" aria-valuenow={completeness.completed} aria-valuemin={0} aria-valuemax={completeness.total} aria-label="Document completeness">
                      <div className="h-full bg-primary" style={{ width: `${completeness.total ? Math.round((completeness.completed / completeness.total) * 100) : 0}%` }} />
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{completeness.completed} of {completeness.total} required documents received</p>
                    {completeness.missing.length > 0 && <p className="text-sm text-destructive">Still needed: {completeness.missing.join(", ")}</p>}
                  </>
                )}
              </div>
              <SubmitWithdrawActions token={token} applicationId={app.id} status={app.status} />
            </section>
          )}

          {tab === "Profile" && (
            <ProfileForm
              token={token}
              applicationId={app.id}
              applicant={JSON.parse(JSON.stringify(applicant)) as Record<string, string | null>}
              application={{ program: app.program, applicantType: app.applicantType, yearLevel: app.yearLevel }}
            />
          )}

          {tab === "Education" && (
            <section className="space-y-3">
              <EducationForm token={token} />
              <EducationList applicantId={applicant.id} />
            </section>
          )}

          {tab === "Guardians" && (
            <section className="space-y-3">
              <GuardianForm token={token} />
              <GuardianList applicantId={applicant.id} />
            </section>
          )}

          {tab === "Documents" && completeness && (
            <section className="space-y-2" aria-label="Documents">
              {completeness.items.map((item) => (
                <div key={item.documentCode} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
                  <span className="font-medium">{item.label}</span>
                  {item.required && <Badge variant="outline">required</Badge>}
                  <Badge variant={item.status === "VERIFIED" ? "default" : item.status === "REJECTED" ? "destructive" : "secondary"}>{item.status}</Badge>
                  <span className="ml-auto">
                    <DocumentUploadWidget token={token} applicationId={app.id} documentCode={item.documentCode} label={item.label} />
                  </span>
                  {item.status === "REJECTED" && (
                    <p className="w-full text-xs text-destructive">
                      Rejected: {app.documents.find((d) => d.documentCode === item.documentCode)?.rejectionReason ?? "See admissions."} Please re-upload.
                    </p>
                  )}
                </div>
              ))}
            </section>
          )}

          {tab === "Fee" && (
            <section className="rounded-md border p-4 text-sm" aria-label="Application fee">
              {app.cycle.applicationFeeWaived || !app.cycle.applicationFeeAmount ? (
                <p>No application fee is required for this cycle.</p>
              ) : (
                <>
                  <p>Application fee: <span className="font-medium">PHP {app.cycle.applicationFeeAmount.toFixed(2)}</span></p>
                  <FeeStatus applicationId={app.id} applicantId={applicant.id} />
                  <p className="mt-2 text-muted-foreground">
                    Pay via the payment gateway link sent to your email, or at the cashier with reference{" "}
                    <span className="font-mono">{app.applicationNumber}</span>. Your receipt is attached automatically once payment is confirmed.
                  </p>
                </>
              )}
            </section>
          )}

          {tab === "Exam" && (
            <section className="space-y-3" aria-label="Entrance exam">
              {app.examSchedules.length === 0 && <p className="text-sm text-muted-foreground">No exam scheduled yet. Admissions will schedule yours after submission review.</p>}
              {app.examSchedules.map((s) => (
                <div key={s.id} className="rounded-md border p-3 text-sm">
                  <p className="font-medium">{s.exam.name}</p>
                  <p className="text-muted-foreground">
                    {s.exam.examDate.toISOString().slice(0, 10)} · {s.exam.venue}{s.room ? ` · Room ${s.room}` : ""} · Seat {s.seatNumber ?? "TBA"}
                  </p>
                  {s.admitCardUrl && <p className="mt-1"><a className="underline" href={s.admitCardUrl}>Download admit card</a></p>}
                  {s.attended === true && <Badge>checked in</Badge>}
                  {s.noShow && <Badge variant="destructive">no show</Badge>}
                </div>
              ))}
              {examScores?.ok && (examScores.data as Record<string, unknown>[]).length > 0 && (
                <div className="rounded-md border p-3 text-sm">
                  <p className="font-medium">Released scores</p>
                  {(examScores.data as Record<string, unknown>[]).map((s, i) => (
                    <p key={i}>{String(s.examName)} — total {String(s.totalScore)} / {String(s.maxScore)} {s.passed ? "· passed" : ""}</p>
                  ))}
                </div>
              )}
              <ExamRegister token={token} applicationId={app.id} cycleId={app.cycleId} />
            </section>
          )}

          {tab === "Interview" && (
            <section className="space-y-2" aria-label="Interview">
              {app.interviews.length === 0 && <p className="text-sm text-muted-foreground">No interview scheduled yet.</p>}
              {app.interviews.map((iv) => (
                <div key={iv.id} className="rounded-md border p-3 text-sm">
                  <p className="font-medium">{iv.scheduledAt.toISOString().slice(0, 16).replace("T", " ")} · {iv.durationMinutes} min · {iv.mode}</p>
                  <p className="text-muted-foreground">{iv.venue}{iv.meetingUrl ? ` · ${iv.meetingUrl}` : ""}</p>
                  <Badge variant="secondary">{iv.status}</Badge>
                </div>
              ))}
            </section>
          )}

          {tab === "Decision" && (
            <section className="space-y-3" aria-label="Decision and offer">
              {app.status === "WAITLISTED" && (
                <div className="rounded-md border p-4 text-sm">
                  <p className="font-medium">You are on the waitlist</p>
                  <p className="text-muted-foreground">If a slot opens, we will promote you automatically and email your offer.</p>
                </div>
              )}
              {app.offer ? (
                <div className="space-y-3 rounded-md border p-4 text-sm">
                  <p className="font-medium">Offer {app.offer.offerNumber}</p>
                  <p className="text-muted-foreground">
                    Expires {app.offer.expiresAt.toISOString().slice(0, 10)}
                    {app.offer.reservationFeeAmount ? ` · Reservation fee PHP ${app.offer.reservationFeeAmount.toFixed(2)}` : ""}
                  </p>
                  {app.offer.offerLetterBlobUrl && <p><a className="underline" href={app.offer.offerLetterBlobUrl}>Download offer letter</a></p>}
                  {app.offer.acceptanceFormBlobUrl && <p><a className="underline" href={app.offer.acceptanceFormBlobUrl}>Download acceptance form</a></p>}
                  {app.offer.reservationSlipBlobUrl && <p><a className="underline" href={app.offer.reservationSlipBlobUrl}>Download reservation slip</a></p>}
                  {app.offer.acceptedAt ? (
                    <Badge>Offer accepted — conversion & enrollment next</Badge>
                  ) : app.offer.declinedAt ? (
                    <Badge variant="secondary">Offer declined</Badge>
                  ) : (
                    <OfferResponseActions token={token} applicationId={app.id} expired={app.offer.expiresAt < new Date()} />
                  )}
                  <p className="text-xs text-muted-foreground">
                    <Link className="underline" href={`/apply/${token}/accept`}>Acceptance page</Link> ·{" "}
                    <Link className="underline" href={`/apply/${token}/decline`}>Decline page</Link>
                  </p>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No decision yet. Decisions appear here once admissions completes its review.</p>
              )}
            </section>
          )}

          {tab === "Status" && (
            <section className="space-y-2 rounded-md border p-4 text-sm" aria-label="Public status summary">
              <p className="font-medium">Shareable status summary</p>
              <p>Application: {app.applicationNumber} · {app.program}</p>
              <p>Status: {String(myStatus?.status ?? app.status).replace(/_/g, " ")}</p>
              <p className="text-muted-foreground">{String(myStatus?.nextStep ?? "")}</p>
              <p className="text-xs text-muted-foreground">This summary intentionally excludes internal scores and deliberations. Share it with guardians as needed.</p>
            </section>
          )}
        </>
      )}
    </main>
  );
}

async function EducationList({ applicantId }: { applicantId: string }) {
  const rows = await prisma.applicantEducation.findMany({ where: { applicantId }, orderBy: { yearGraduated: "desc" } });
  if (!rows.length) return <p className="text-sm text-muted-foreground">No education history yet.</p>;
  return (
    <ul className="space-y-1 text-sm">
      {rows.map((e) => (
        <li key={e.id} className="rounded-md border p-2">
          {e.institutionName} — {e.level} {e.yearGraduated ? `(${e.yearGraduated})` : ""} {e.generalAverage ? `· avg ${e.generalAverage}` : ""}
          {e.verified ? <Badge className="ml-2">verified</Badge> : <Badge variant="outline" className="ml-2">pending verification</Badge>}
        </li>
      ))}
    </ul>
  );
}

async function GuardianList({ applicantId }: { applicantId: string }) {
  const rows = await prisma.applicantGuardian.findMany({ where: { applicantId } });
  if (!rows.length) return <p className="text-sm text-muted-foreground">No guardians added yet.</p>;
  return (
    <ul className="space-y-1 text-sm">
      {rows.map((g) => (
        <li key={g.id} className="rounded-md border p-2">{g.firstName} {g.lastName} — {g.relationship}{g.isPrimary ? " (primary)" : ""}</li>
      ))}
    </ul>
  );
}

async function FeeStatus({ applicationId, applicantId }: { applicationId: string; applicantId: string }) {
  const [doc, payment] = await Promise.all([
    prisma.applicationDocument.findUnique({ where: { applicationId_documentCode: { applicationId, documentCode: "APPLICATION_FEE_RECEIPT" } } }),
    prisma.payment.findFirst({ where: { applicantId, method: "APPLICATION_FEE", voidedAt: null } }),
  ]);
  const paid = doc?.requirementStatus === "VERIFIED" || !!payment;
  return <p className="mt-1">{paid ? <Badge>Fee paid — receipt attached</Badge> : <Badge variant="destructive">Fee outstanding</Badge>}</p>;
}

async function ExamRegister({ token, applicationId, cycleId }: { token: string; applicationId: string; cycleId: string }) {
  const exams = await prisma.entranceExam.findMany({ where: { cycleId }, orderBy: { examDate: "asc" } });
  if (!exams.length) return null;
  return (
    <div className="space-y-2 rounded-md border p-3 text-sm">
      <p className="font-medium">Register for an entrance exam</p>
      {exams.map((e) => (
        <form
          key={e.id}
          className="flex flex-wrap items-center gap-2"
          action={async () => {
            "use server";
            await registerApplicantForExam(e.id, applicationId, token);
          }}
        >
          <span>{e.name} — {e.examDate.toISOString().slice(0, 10)} · {e.venue} ({e.registeredCount}/{e.capacity})</span>
          <Button type="submit" size="sm" variant="outline" className="ml-auto">Register</Button>
        </form>
      ))}
    </div>
  );
}

export default function ApplicantPortalPage(props: Parameters<typeof ApplicantPortalPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ApplicantPortalPageContent {...props} />
    </Suspense>
  );
}
