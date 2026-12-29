import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { eteeapMinExperienceYears } from "@/lib/continuing/schemas";


const STEP_LABELS: Array<[string, string[]]> = [
  ["Application received", ["APPLICATION"]],
  ["Document review", ["DOCUMENT_REVIEW"]],
  ["Assessments", ["ASSESSMENT_SCHEDULED", "ASSESSMENT_IN_PROGRESS"]],
  ["Panel deliberation", ["PANEL_DELIBERATION"]],
  ["Decision", ["DECISION_PENDING", "APPROVED"]],
];

async function EteeapPublicStatusPageContent({ params }: PageProps<"/eteeap/[applicationNumber]">) {
  const { applicationNumber } = await params;
  const app = await prisma.eTEEAPApplication.findUnique({
    where: { applicationNumber },
    select: {
      applicationNumber: true, applicantName: true, targetProgram: true, status: true,
      submittedAt: true, assessmentScheduledAt: true, decisionRecord: { select: { decision: true, approvedCredits: true, remainingCredits: true } },
      assessments: { select: { assessmentType: true, result: true } },
    },
  }).catch(() => null);
  if (!app) {
    return (
      <main className="mx-auto max-w-xl space-y-3 p-4 py-10">
        <h1 className="text-2xl font-semibold">Application not found</h1>
        <p className="text-sm text-muted-foreground">No ETEEAP application with number {applicationNumber} was found. Check the number in your confirmation (format ETEEAP-YYYY-#####).</p>
      </main>
    );
  }
  const currentStep = STEP_LABELS.findIndex(([, statuses]) => statuses.includes(app.status));
  return (
    <main className="mx-auto max-w-xl space-y-4 p-4 py-10">
      <h1 className="text-2xl font-semibold">ETEEAP application {app.applicationNumber}</h1>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">{app.applicantName}</span>
        <Badge>{app.status.replace(/_/g, " ")}</Badge>
        <span className="text-muted-foreground">{app.targetProgram} · submitted {app.submittedAt.toISOString().slice(0, 10)}</span>
      </div>
      <ol className="space-y-2 text-sm">
        {STEP_LABELS.map(([label, statuses], i) => (
          <li key={label} className={i <= currentStep ? "font-medium" : "text-muted-foreground"}>
            {i <= currentStep ? "●" : "○"} {label}
            {statuses.includes(app.status) && app.status === "APPROVED" ? "" : ""}
          </li>
        ))}
      </ol>
      {app.status === "ASSESSMENT_SCHEDULED" && app.assessmentScheduledAt && (
        <p className="text-sm">Assessments begin {app.assessmentScheduledAt.toISOString().slice(0, 10)}.</p>
      )}
      {app.assessments.length > 0 && (
        <div className="space-y-1 text-sm">
          <p className="font-medium">Assessments</p>
          {app.assessments.map((a, i) => <p key={i} className="text-muted-foreground">{a.assessmentType.replace(/_/g, " ")} — {a.result}</p>)}
        </div>
      )}
      {app.decisionRecord && (
        <div className="space-y-1 rounded-md border p-3 text-sm">
          <p><strong>Decision:</strong> {app.decisionRecord.decision.replace(/_/g, " ")}</p>
          <p>Approved credits: {app.decisionRecord.approvedCredits} · Remaining: {app.decisionRecord.remainingCredits}</p>
        </div>
      )}
      <p className="text-xs text-muted-foreground">Minimum work experience for ETEEAP: {eteeapMinExperienceYears()} years. Questions? Contact the continuing education unit.</p>
    </main>
  );
}

export default function EteeapPublicStatusPage(props: Parameters<typeof EteeapPublicStatusPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <EteeapPublicStatusPageContent {...props} />
    </Suspense>
  );
}
