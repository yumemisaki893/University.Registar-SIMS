import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { SavedReportActions, SavedReportForm } from "@/components/qa/forms";
import { WAREHOUSE_VIEWS } from "@/lib/warehouse/views";
import { runSavedReport } from "@/lib/research/saved-reports";
import { CoePackButton } from "@/components/research/forms2";

async function SavedReportsPageContent({ searchParams }: PageProps<"/research/reports">) {
  const user = await requireRole("ADMIN", "INSTITUTIONAL_RESEARCHER");
  const sp = await searchParams;
  const runId = typeof sp?.run === "string" ? sp.run : undefined;
  const reports = await prisma.savedReport.findMany({
    where: user.role === "ADMIN" ? {} : { ownerId: user.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  }).catch(() => []);
  let runRows: Record<string, unknown>[] = [];
  let runName = "";
  if (runId) {
    const res = await runSavedReport(runId).catch(() => null);
    if (res?.ok) runRows = res.data.rows;
    const rep = reports.find((r) => r.id === runId);
    runName = rep?.name ?? runId;
  }
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Saved Reports</h1>
      <CoePackButton />
      <SavedReportForm views={WAREHOUSE_VIEWS} />
      <div className="space-y-2">
        {reports.map((r) => {
          const sched = r.scheduleJson as { cadence?: string; recipients?: string[] } | null;
          return (
            <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
              <span className="font-medium">{r.name}</span>
              <Badge variant="outline">{r.viewName}</Badge>
              {sched ? <Badge>scheduled {sched.cadence} → {(sched.recipients ?? []).join(", ")}</Badge> : <Badge variant="secondary">unscheduled</Badge>}
              <span className="text-xs text-muted-foreground">{r.lastRunAt ? `last run ${r.lastRunAt.toISOString().slice(0, 16).replace("T", " ")}` : "never run"}</span>
              <span className="ml-auto inline-flex items-center gap-2">
                <a className="underline" href={`/research/reports?run=${r.id}`}>Run now</a>
                <SavedReportActions reportId={r.id} />
              </span>
            </div>
          );
        })}
        {reports.length === 0 && <p className="text-sm text-muted-foreground">No saved reports.</p>}
      </div>
      {runId && (
        <div className="space-y-2">
          <h2 className="font-semibold">Results — {runName}</h2>
          <div className="overflow-auto rounded-md border">
            <table className="w-full text-xs">
              <thead><tr className="border-b text-left text-muted-foreground">{(runRows[0] ? Object.keys(runRows[0]) : []).map((c) => <th key={c} className="p-1.5">{c}</th>)}</tr></thead>
              <tbody>
                {runRows.map((r, i) => (
                  <tr key={i} className="border-b last:border-0">{Object.values(r).map((v, j) => <td key={j} className="p-1.5">{v === null ? "—" : String(v)}</td>)}</tr>
                ))}
              </tbody>
            </table>
            {runRows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No rows returned.</p>}
          </div>
        </div>
      )}
    </section>
  );
}

export default function SavedReportsPage(props: Parameters<typeof SavedReportsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <SavedReportsPageContent {...props} />
    </Suspense>
  );
}
