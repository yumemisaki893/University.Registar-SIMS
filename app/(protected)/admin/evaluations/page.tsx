import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { activateEvaluationPeriod, closeEvaluationPeriod, createEvaluationPeriod, flagEvaluationResponse } from "@/lib/evaluation/actions";
import { getDepartmentEvaluationRollup } from "@/lib/evaluation/actions";
import { DEFAULT_INSTRUMENT_V1 } from "@/lib/evaluation/instruments/default-v1";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

async function AdminEvaluationsPageContent() {
  await requireRole("ADMIN");
  const [periods, terms] = await Promise.all([
    prisma.facultyEvaluationPeriod.findMany({ orderBy: { opensAt: "desc" }, include: { term: true, _count: { select: { responses: true } } } }),
    prisma.term.findMany({ orderBy: { startDate: "desc" }, select: { id: true, code: true } }),
  ]);
  const latest = periods[0];
  const rollup = latest ? await getDepartmentEvaluationRollup(latest.id).catch(() => null) : null;

  async function create(formData: FormData) {
    "use server";
    await createEvaluationPeriod({
      termId: String(formData.get("termId")),
      opensAt: new Date(String(formData.get("opensAt"))).toISOString(),
      closesAt: new Date(String(formData.get("closesAt"))).toISOString(),
      instrumentJson: DEFAULT_INSTRUMENT_V1,
    });
  }

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Faculty Evaluations (SET)</h1>
      <form action={create} className="grid gap-2 rounded-md border p-3 sm:grid-cols-4">
        <p className="font-semibold sm:col-span-4">Open a period (default instrument v1)</p>
        <label className="block space-y-1 text-sm">Term
          <select name="termId" required className="flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm" defaultValue="">
            {terms.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}
          </select>
        </label>
        <label className="block space-y-1 text-sm">Opens<Input name="opensAt" type="datetime-local" required /></label>
        <label className="block space-y-1 text-sm">Closes<Input name="closesAt" type="datetime-local" required /></label>
        <div className="flex items-end"><Button type="submit" size="sm">Create period</Button></div>
      </form>

      <div className="space-y-2">
        {periods.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{p.term.code}</span>
            <Badge variant={p.isActive ? "default" : "secondary"}>{p.isActive ? "ACTIVE" : "closed"}</Badge>
            <span className="text-muted-foreground">{p.opensAt.toISOString().slice(0, 10)} → {p.closesAt.toISOString().slice(0, 10)} · {p._count.responses} responses</span>
            <span className="ml-auto inline-flex gap-1">
              {p.isActive ? (
                <form action={async () => { "use server"; await closeEvaluationPeriod(p.id); }}><Button size="sm" variant="outline" type="submit">Close period</Button></form>
              ) : (
                <form action={async () => { "use server"; await activateEvaluationPeriod(p.id); }}><Button size="sm" variant="outline" type="submit">Reopen</Button></form>
              )}
            </span>
          </div>
        ))}
        {periods.length === 0 && <p className="text-sm text-muted-foreground">No evaluation periods yet.</p>}
      </div>

      {rollup?.ok && latest && (
        <div className="rounded-md border p-3">
          <h2 className="font-semibold">Latest rollup — {latest.term.code} (anonymous)</h2>
          <ul className="mt-1 space-y-1 text-sm">
            {(rollup.data as { name: string; average: number; responseCount: number }[]).map((r) => (
              <li key={r.name} className="flex justify-between border-b py-1 last:border-0">
                <span>{r.name}</span><span>{r.average.toFixed(2)} · {r.responseCount} responses</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">Raw responses require the audited investigation flow (evaluation.raw.view). Flag abusive comments from the rollup detail.</p>
          <FlagHelper periodId={latest.id} />
        </div>
      )}
    </section>
  );
}

function FlagHelper({ periodId }: { periodId: string }) {
  return (
    <form
      className="mt-3 flex flex-wrap items-end gap-2 print:hidden"
      action={async (fd: FormData) => {
        "use server";
        await flagEvaluationResponse(String(fd.get("responseId")), String(fd.get("reason") || "Flagged for review"));
      }}
    >
      <input type="hidden" name="periodId" value={periodId} />
      <label className="block space-y-1 text-sm">Response ID to flag<Input name="responseId" required className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" /></label>
      <label className="block space-y-1 text-sm">Reason<Input name="reason" required className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" /></label>
      <Button type="submit" size="sm" variant="outline">Flag response</Button>
    </form>
  );
}

export default function AdminEvaluationsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AdminEvaluationsPageContent />
    </Suspense>
  );
}
