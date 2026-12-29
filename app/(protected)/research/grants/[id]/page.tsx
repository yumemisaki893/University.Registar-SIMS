import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { DisbursementForm, GrantReportForm, GrantWorkflowButtons, UtilizationForm, UtilizationReviewButtons } from "@/components/research/forms";
import { reviewGrantReport } from "@/lib/research/grants";
import { Button } from "@/components/ui/button";

async function ResearchGrantDetailPageContent({ params }: PageProps<"/research/grants/[id]">) {
  await requireRole("RESEARCH_DIRECTOR", "ADMIN", "FACULTY", "DEPARTMENT_HEAD", "ICT_SENIOR");
  const { id } = await params;
  const grant = await prisma.researchGrant.findUnique({
    where: { id },
    include: {
      agency: { select: { code: true, name: true } },
      leadFaculty: { select: { firstName: true, lastName: true } },
      disbursements: { orderBy: { receivedAt: "desc" } },
      utilizations: { orderBy: { incurredAt: "desc" } },
      reports: { orderBy: { dueDate: "asc" } },
    },
  }).catch(() => null);
  if (!grant) return <p className="text-sm text-destructive">Grant not found.</p>;
  const utilizationPct = Number(grant.totalAmount) > 0 ? Math.round((Number(grant.utilizedAmount) / Number(grant.totalAmount)) * 100) : 0;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{grant.title}</h1>
        <Badge variant="outline">{grant.agency.code} · {grant.grantNumber}</Badge>
        <Badge>{grant.status.replace(/_/g, " ")}</Badge>
        <GrantWorkflowButtons grantId={grant.id} status={grant.status} />
      </div>
      <div className="grid gap-2 rounded-md border p-4 text-sm sm:grid-cols-4">
        <p><strong>Total:</strong> {grant.currency} {Number(grant.totalAmount).toLocaleString()}</p>
        <p><strong>Released:</strong> {Number(grant.releasedAmount).toLocaleString()}</p>
        <p><strong>Utilized:</strong> {Number(grant.utilizedAmount).toLocaleString()} ({utilizationPct}%)</p>
        <p><strong>Remaining:</strong> {Number(grant.remainingAmount).toLocaleString()}</p>
        <p><strong>Lead:</strong> {grant.leadFaculty.lastName}, {grant.leadFaculty.firstName}</p>
        <p><strong>Period:</strong> {grant.startDate.toISOString().slice(0, 10)} – {(grant.extensionUntil ?? grant.endDate).toISOString().slice(0, 10)}</p>
        {grant.contractBlobUrl && <p><a className="underline" href={grant.contractBlobUrl} target="_blank" rel="noreferrer">Contract</a></p>}
      </div>
      <DisbursementForm grantId={grant.id} />
      <div className="space-y-1">
        {grant.disbursements.map((d) => <p key={d.id} className="text-sm">{d.tranche} — {Number(d.amount).toLocaleString()} · {d.receivedAt.toISOString().slice(0, 10)}{d.referenceNumber ? ` · ${d.referenceNumber}` : ""}</p>)}
      </div>
      <UtilizationForm grantId={grant.id} />
      <div className="space-y-1">
        {grant.utilizations.map((u) => (
          <div key={u.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span className="font-medium">{u.category.replace(/_/g, " ")}</span>
            <Badge variant={u.status === "APPROVED" ? "default" : u.status === "REJECTED" ? "destructive" : "secondary"}>{u.status}</Badge>
            <span className="text-muted-foreground">{Number(u.amount).toLocaleString()} · {u.description}</span>
            {(u.status === "SUBMITTED" || u.status === "UNDER_REVIEW") && <UtilizationReviewButtons id={u.id} />}
          </div>
        ))}
      </div>
      <GrantReportForm grantId={grant.id} />
      <div className="space-y-1">
        {grant.reports.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span className="font-medium">{r.reportType.replace(/_/g, " ")}</span>
            <Badge variant={r.status === "ACCEPTED" ? "default" : r.status === "REJECTED" ? "destructive" : "secondary"}>{r.status.replace(/_/g, " ")}</Badge>
            <span className="text-muted-foreground">due {r.dueDate.toISOString().slice(0, 10)}{r.reportBlobUrl ? <> · <a className="underline" href={r.reportBlobUrl} target="_blank" rel="noreferrer">report</a></> : ""}</span>
            {r.status === "SUBMITTED" && (
              <span className="flex gap-1">
                <form action={async () => { "use server"; await reviewGrantReport(r.id, { status: "ACCEPTED" }); }}>
                  <Button size="sm" type="submit">Accept</Button>
                </form>
                <form action={async () => { "use server"; await reviewGrantReport(r.id, { status: "REVISION_REQUIRED" }); }}>
                  <Button size="sm" variant="outline" type="submit">Revision</Button>
                </form>
              </span>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

export default function ResearchGrantDetailPage(props: Parameters<typeof ResearchGrantDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ResearchGrantDetailPageContent {...props} />
    </Suspense>
  );
}
