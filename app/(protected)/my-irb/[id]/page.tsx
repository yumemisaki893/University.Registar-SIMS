import { Suspense } from "react";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { AdverseEventForm, AmendmentForm, ContinuingReviewForm, WithdrawIrbButton } from "@/components/research/forms2";

async function MyIrbDetailPageContent({ params }: PageProps<"/my-irb/[id]">) {
  const actor = await requireUser();
  const { id } = await params;
  const app = await prisma.ethicsReviewApplication.findUnique({ where: { id }, include: { amendments: true, continuingReviewsList: true, adverseEventsList: true } }).catch(() => null);
  if (!app || app.submittedById !== actor.id) return <p className="text-sm text-destructive">Application not found.</p>;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{app.title}</h1>
        <Badge variant="outline">{app.protocolNumber}</Badge>
        <Badge>{String(app.status).replace(/_/g, " ")}</Badge>
        <WithdrawIrbButton applicationId={app.id} />
      </div>
      {app.conditions && <p className="text-sm"><strong>Conditions/decision notes:</strong> {app.conditions}</p>}
      {app.approvalValidUntil && <p className="text-sm">Approval valid until {app.approvalValidUntil.toISOString().slice(0, 10)}</p>}
      <AmendmentForm applicationId={app.id} />
      <ContinuingReviewForm applicationId={app.id} />
      <AdverseEventForm applicationId={app.id} />
      <div className="space-y-1 text-sm">
        {app.amendments.map((am) => <p key={am.id}>Amendment #{am.amendmentNumber} — {am.decision ?? "SUBMITTED"}: {am.description}</p>)}
        {app.adverseEventsList.map((ev) => <p key={ev.id}>Adverse event ({String(ev.severity)}) — {ev.resolvedAt ? "RESOLVED" : "OPEN"}</p>)}
      </div>
    </section>
  );
}

export default function MyIrbDetailPage(props: Parameters<typeof MyIrbDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyIrbDetailPageContent {...props} />
    </Suspense>
  );
}
