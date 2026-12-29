import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { AdverseEventActions, AdverseEventForm, AmendmentForm, AmendmentReviewButtons, AssignReviewersForm, ContinuingDecisionButtons, ContinuingReviewForm, IrbDecisionForm, IrbMeetingForm, IrbScreenButtons, WithdrawIrbButton } from "@/components/research/forms2";

async function IrbApplicationDetailPageContent({ params }: PageProps<"/irb/applications/[id]">) {
  await requireRole("RESEARCH_DIRECTOR", "IRB_CHAIR", "IRB_MEMBER", "ADMIN", "ICT_SENIOR");
  const { id } = await params;
  const [app, reviewers] = await Promise.all([
    prisma.ethicsReviewApplication.findUnique({ where: { id }, include: { amendments: { orderBy: { submittedAt: "desc" } }, continuingReviewsList: { orderBy: { dueAt: "desc" } }, adverseEventsList: { orderBy: { occurredAt: "desc" } } } }).catch(() => null),
    prisma.faculty.findMany({ where: { isActive: true, isIRBMember: true }, orderBy: { lastName: "asc" }, select: { id: true, firstName: true, lastName: true } }).catch(() => []),
  ]);
  if (!app) return <p className="text-sm text-destructive">Application not found.</p>;
  const assigned = (app.assignedReviewersJson as Array<{ facultyId?: string; reviewerId?: string }> | null) ?? [];
  const isAssigned = (fid: string) => assigned.some((r) => r.facultyId === fid || r.reviewerId === fid);
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{app.title}</h1>
        <Badge variant="outline">{app.protocolNumber}</Badge>
        <Badge>{String(app.status).replace(/_/g, " ")}</Badge>
        <WithdrawIrbButton applicationId={app.id} />
      </div>
      <div className="rounded-md border p-4 text-sm">
        <p><strong>Type:</strong> {app.reviewType} · <strong>Risk:</strong> {app.riskLevel} · <strong>Participants:</strong> {app.participantCount ?? 0} · <strong>Population:</strong> {(app.populationJson as string[]).join(", ")}</p>
        <p><a className="underline" href={app.submissionBlobUrl} target="_blank" rel="noreferrer">Protocol document</a>{app.consentFormBlobUrl ? <> · <a className="underline" href={app.consentFormBlobUrl} target="_blank" rel="noreferrer">Consent form</a></> : ""}</p>
        {app.conditions && <p><strong>Conditions:</strong> {app.conditions}</p>}
        {app.approvalValidUntil && <p><strong>Valid until:</strong> {app.approvalValidUntil.toISOString().slice(0, 10)}</p>}
        {app.screeningNotes && <p className="text-muted-foreground">Screening: {app.screeningNotes}</p>}
      </div>
      {String(app.status) === "SUBMITTED" && <IrbScreenButtons applicationId={app.id} />}
      {(String(app.status) === "SCREENED" || String(app.status) === "ASSIGNED" || String(app.status) === "UNDER_REVIEW") && (
        <AssignReviewersForm applicationId={app.id} reviewers={reviewers.map((r) => ({ id: r.id, label: `${r.lastName}, ${r.firstName}${isAssigned(r.id) ? " (assigned)" : ""}` }))} />
      )}
      <IrbMeetingForm applicationId={app.id} />
      <IrbDecisionForm applicationId={app.id} />
      <AmendmentForm applicationId={app.id} />
      <div className="space-y-1">
        {app.amendments.map((am) => (
          <div key={am.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span className="font-medium">Amendment #{am.amendmentNumber}</span><Badge>{am.decision ?? "SUBMITTED"}</Badge>
            <span className="text-muted-foreground">{am.description}</span>
            {!am.decision && <AmendmentReviewButtons amendmentId={am.id} />}
          </div>
        ))}
      </div>
      <ContinuingReviewForm applicationId={app.id} />
      <div className="space-y-1">
        {app.continuingReviewsList.map((cr) => (
          <div key={cr.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span className="font-medium">Continuing review #{cr.reviewNumber}</span><Badge>{cr.decision ?? "SUBMITTED"}</Badge>
            <span className="text-muted-foreground">adverse events: {cr.adverseEventCount}</span>
            {!cr.decision && <ContinuingDecisionButtons reviewId={cr.id} />}
          </div>
        ))}
      </div>
      <AdverseEventForm applicationId={app.id} />
      <div className="space-y-1">
        {app.adverseEventsList.map((ev) => (
          <div key={ev.id} className="space-y-1 rounded-md border p-2 text-sm">
            <p><span className="font-medium">{String(ev.severity)}</span> <Badge variant="destructive">{ev.resolvedAt ? "RESOLVED" : "OPEN"}</Badge> <span className="text-muted-foreground">{ev.occurredAt.toISOString().slice(0, 10)} — {ev.description}</span></p>
            <AdverseEventActions eventId={ev.id} />
          </div>
        ))}
      </div>
    </section>
  );
}

export default function IrbApplicationDetailPage(props: Parameters<typeof IrbApplicationDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IrbApplicationDetailPageContent {...props} />
    </Suspense>
  );
}
