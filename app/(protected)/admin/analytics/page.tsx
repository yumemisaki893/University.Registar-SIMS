import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { AlertActions, RunModelButton } from "@/components/phase13/forms";
import { listPredictiveAlertsForCounselor } from "@/lib/analytics/run";

async function AnalyticsPageContent() {
  await requireRole("ADMIN", "INSTITUTIONAL_RESEARCHER", "COUNSELOR");
  const [runs, alerts] = await Promise.all([
    prisma.predictiveModelRun.findMany({ orderBy: { runAt: "desc" }, take: 20 }).catch(() => []),
    listPredictiveAlertsForCounselor().catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Predictive Analytics</h1>
        <Badge variant="outline">CHED responsible-AI compliant — see AI_COMPLIANCE.md</Badge>
        <span className="ml-auto"><RunModelButton /></span>
      </div>
      <div className="rounded-md border border-amber-600/40 p-3 text-sm">
        <p className="font-medium">This is a prediction, not a decision.</p>
        <p className="text-muted-foreground">Scores are support prompts for human counselors. No automated academic or disciplinary action may be based on model output alone. Students do not see their alerts (deliberate policy) but may request a review.</p>
      </div>
      <div className="space-y-2">
        <h2 className="font-semibold">Model runs</h2>
        {runs.map((r) => {
          const fairness = r.fairnessMetricsJson as { maxDisparity?: number } | null;
          return (
            <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
              <Link className="font-mono underline" href={`/admin/analytics/runs/${r.id}`}>{r.modelName} v{r.modelVersion}</Link>
              <Badge variant={r.reviewStatus === "APPROVED" ? "default" : r.reviewStatus === "NEEDS_ADJUSTMENT" ? "destructive" : "secondary"}>{r.reviewStatus}</Badge>
              {fairness && fairness.maxDisparity !== undefined && fairness.maxDisparity > 1.2 && <Badge variant="destructive">fairness flag {fairness.maxDisparity}×</Badge>}
              <span className="text-muted-foreground">{r.studentCount} students · {r.runAt.toISOString().slice(0, 10)}</span>
            </div>
          );
        })}
        {runs.length === 0 && <p className="text-sm text-muted-foreground">No runs yet.</p>}
      </div>
      <div className="space-y-2">
        <h2 className="font-semibold">Approved alerts for counselors ({alerts.length})</h2>
        {alerts.map((a) => {
          const explanation = (a.explanationJson as { feature: string; contribution: number }[] | null) ?? [];
          return (
            <div key={String(a.id)} className="space-y-1 rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{String((a.student as { lastName?: string })?.lastName ?? "")} ({String((a.student as { studentId?: string })?.studentId ?? "")})</span>
                <Badge variant={Number(a.score) >= 0.85 ? "destructive" : "secondary"}>score {String(a.score)}</Badge>
                <Badge variant="outline">{String(a.alertType)}</Badge>
                {Boolean(a.acknowledged) && <Badge>acknowledged</Badge>}
                <span className="ml-auto"><AlertActions alertId={String(a.id)} /></span>
              </div>
              <p className="text-xs text-muted-foreground">Top factors: {explanation.slice(0, 3).map((e) => `${e.feature} (${e.contribution > 0 ? "+" : ""}${e.contribution})`).join(" · ")}</p>
              {Boolean(a.actionTakenNote) && <p className="text-xs text-destructive">{String(a.actionTakenNote)}</p>}
            </div>
          );
        })}
        {alerts.length === 0 && <p className="text-sm text-muted-foreground">No approved alerts awaiting action.</p>}
      </div>
    </section>
  );
}

export default function AnalyticsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AnalyticsPageContent />
    </Suspense>
  );
}
