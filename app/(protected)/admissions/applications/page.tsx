import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { computeApplicationCompleteness } from "@/lib/admissions/application";

async function AdmissionsApplicationsPageContent({ searchParams }: PageProps<"/admissions/applications">) {
  const user = await requireRole("ADMIN", "ADMISSIONS_OFFICER", "ADMISSIONS_EVALUATOR");
  const sp = await searchParams;
  const str = (k: string) => (typeof sp?.[k] === "string" ? (sp[k] as string) : undefined);
  const cycleId = str("cycleId");
  const program = str("program");
  const status = str("status");
  const applicantType = str("applicantType");
  const docsMissing = str("docsMissing") === "1";
  const minScore = str("minScore") ? Number(str("minScore")) : undefined;
  const sort = str("sort") ?? "recent";

  const rows = await prisma.application.findMany({
    where: {
      ...(cycleId ? { cycleId } : {}),
      ...(program ? { program: { contains: program, mode: "insensitive" as const } } : {}),
      ...(status ? { status: status as never } : {}),
      ...(applicantType ? { applicantType: applicantType as never } : {}),
      ...(minScore !== undefined ? { examScores: { some: { totalScore: { gte: minScore } } } } : {}),
      ...(user.role === "ADMISSIONS_EVALUATOR" ? { OR: [{ interviews: { some: { interviewerIdsJson: { array_contains: user.id } } } }, { cycle: { isActive: true } }] } : {}),
    },
    orderBy: sort === "score" ? { createdAt: "desc" } : { createdAt: "desc" },
    take: 200,
    include: {
      applicant: { select: { firstName: true, lastName: true, email: true } },
      documents: { select: { requirementStatus: true } },
      examScores: { select: { totalScore: true } },
      interviews: { select: { recommendation: true, status: true } },
      cycle: { select: { code: true } },
    },
  });
  const cycles = await prisma.applicationCycle.findMany({ orderBy: { opensAt: "desc" }, select: { id: true, code: true } });

  let enriched = rows.map((r) => ({
    ...r,
    bestScore: r.examScores.length ? Math.max(...r.examScores.map((s) => s.totalScore)) : null,
    recommendation: r.interviews.find((i) => i.status === "COMPLETED")?.recommendation ?? null,
  }));
  if (sort === "score") enriched = [...enriched].sort((a, b) => (b.bestScore ?? -1) - (a.bestScore ?? -1));
  if (docsMissing) {
    const withMissing: string[] = [];
    enriched = enriched.filter((r) => {
      const pending = r.documents.some((d) => d.requirementStatus === "PENDING" || d.requirementStatus === "REJECTED");
      if (pending) withMissing.push(r.id);
      return pending;
    });
    void withMissing;
  }
  const shown = enriched.slice(0, 100);
  // Completeness counts for display (sampled to first 25 to bound latency).
  const completeness = new Map<string, { completed: number; total: number }>();
  for (const r of shown.slice(0, 25)) {
    const c = await computeApplicationCompleteness(r.id).catch(() => null);
    if (c) completeness.set(r.id, { completed: c.completed, total: c.total });
  }

  const selectCls = "flex h-9 rounded-md border border-input bg-transparent px-2 text-sm";
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Applications ({enriched.length})</h1>
      <form method="get" className="flex flex-wrap items-end gap-2">
        <label className="block space-y-1 text-sm">Cycle<select name="cycleId" defaultValue={cycleId ?? ""} className={selectCls}><option value="">All</option>{cycles.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
        <label className="block space-y-1 text-sm">Program<input name="program" defaultValue={program ?? ""} className={selectCls} /></label>
        <label className="block space-y-1 text-sm">Status<input name="status" defaultValue={status ?? ""} className={selectCls} /></label>
        <label className="block space-y-1 text-sm">Type<select name="applicantType" defaultValue={applicantType ?? ""} className={selectCls}><option value="">All</option>{["FRESHMEN", "TRANSFER", "SHIFTEE", "SECOND_DEGREE", "INTERNATIONAL"].map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="block space-y-1 text-sm">Min score<input name="minScore" type="number" defaultValue={minScore ?? ""} className={selectCls} /></label>
        <label className="block space-y-1 text-sm">Sort<select name="sort" defaultValue={sort} className={selectCls}><option value="recent">Recent</option><option value="score">Score</option></select></label>
        <label className="inline-flex items-center gap-1 text-sm pb-2"><input type="checkbox" name="docsMissing" value="1" defaultChecked={docsMissing} /> Docs missing</label>
        <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Filter</button>
      </form>
      <div className="space-y-2">
        {shown.map((r) => {
          const c = completeness.get(r.id);
          return (
            <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
              <Link className="font-medium underline" href={`/admissions/applications/${r.id}`}>{r.applicationNumber}</Link>
              <span>{r.applicant.lastName}, {r.applicant.firstName}</span>
              <Badge variant="outline">{r.applicantType}</Badge>
              <Badge>{r.status.replace(/_/g, " ")}</Badge>
              <span className="text-muted-foreground">{r.program} · {r.cycle.code}</span>
              {r.bestScore !== null && <Badge variant="secondary">score {r.bestScore}</Badge>}
              {r.recommendation && <Badge variant="outline">{r.recommendation}</Badge>}
              {c && <Badge variant={c.completed === c.total ? "default" : "destructive"}>docs {c.completed}/{c.total}</Badge>}
              <span className="ml-auto text-xs text-muted-foreground">{r.submittedAt ? `submitted ${r.submittedAt.toISOString().slice(0, 10)}` : "draft"}</span>
            </div>
          );
        })}
        {shown.length === 0 && <p className="text-sm text-muted-foreground">No applications match.</p>}
      </div>
    </section>
  );
}

export default function AdmissionsApplicationsPage(props: Parameters<typeof AdmissionsApplicationsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AdmissionsApplicationsPageContent {...props} />
    </Suspense>
  );
}
