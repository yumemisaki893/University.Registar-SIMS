import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ReviewRunButtons } from "@/components/phase13/forms";

async function AnalyticsRunDetailPageContent({ params }: PageProps<"/admin/analytics/runs/[id]">) {
  await requireRole("ADMIN", "INSTITUTIONAL_RESEARCHER");
  const { id } = await params;
  const run = await prisma.predictiveModelRun.findUnique({ where: { id } });
  if (!run) return <p className="text-sm text-destructive">Run not found.</p>;
  const predictions = (run.predictionsJson as { studentId: string; score: number; explanation: { feature: string; contribution: number }[] }[] | null) ?? [];
  const fairness = run.fairnessMetricsJson as {
    threshold?: number; maxDisparity?: number;
    byGender?: { group: string; rate: number; n: number }[];
    byProgram?: { group: string; rate: number; n: number }[];
    byIncomeProxy?: { group: string; rate: number; n: number }[];
  } | null;
  const top = [...predictions].sort((a, b) => b.score - a.score).slice(0, 25);
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{run.modelName} v{run.modelVersion}</h1>
        <Badge variant={run.reviewStatus === "APPROVED" ? "default" : run.reviewStatus === "NEEDS_ADJUSTMENT" ? "destructive" : "secondary"}>{run.reviewStatus}</Badge>
        <span className="text-muted-foreground">{run.studentCount} students · {run.runAt.toISOString().slice(0, 16).replace("T", " ")}</span>
        <span className="ml-auto"><ReviewRunButtons runId={run.id} /></span>
      </div>
      {run.reviewNotes && <p className="text-sm text-muted-foreground">Review notes: {run.reviewNotes}</p>}
      {fairness && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Fairness metrics (threshold {fairness.threshold}) — max disparity {fairness.maxDisparity}× {Number(fairness.maxDisparity ?? 0) > 1.2 ? <Badge variant="destructive">flagged &gt;1.2× — adjustment note required</Badge> : null}</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            {([["Gender", fairness.byGender], ["Program", fairness.byProgram], ["Income proxy", fairness.byIncomeProxy]] as const).map(([label, rows]) => (
              <div key={label}>
                <p className="text-xs font-medium text-muted-foreground">{label}</p>
                {(rows ?? []).map((r) => <p key={r.group} className="flex justify-between border-b py-0.5 last:border-0"><span>{r.group} (n={r.n})</span><span>{Math.round(r.rate * 100)}%</span></p>)}
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="space-y-1">
        <h2 className="font-semibold">Top predictions (explainable)</h2>
        {top.map((p) => (
          <div key={p.studentId} className="rounded-md border p-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs">{p.studentId.slice(0, 12)}…</span>
              <Badge variant={p.score >= 0.85 ? "destructive" : p.score >= 0.65 ? "secondary" : "outline"}>score {p.score}</Badge>
              <span className="text-muted-foreground">Top factors: {(p.explanation ?? []).slice(0, 3).map((e) => `${e.feature} ${e.contribution > 0 ? "+" : ""}${e.contribution}`).join(" · ")}</span>
            </div>
          </div>
        ))}
        {top.length === 0 && <p className="text-sm text-muted-foreground">No predictions.</p>}
      </div>
      <p className="text-sm"><Link className="underline" href="/admin/analytics">← All runs</Link></p>
    </section>
  );
}

export default function AnalyticsRunDetailPage(props: Parameters<typeof AnalyticsRunDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AnalyticsRunDetailPageContent {...props} />
    </Suspense>
  );
}
