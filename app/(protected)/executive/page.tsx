import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { EnrollmentBarChart, PassRateLineChart } from "@/components/research/charts";

async function ExecutiveDashboardPageContent({ searchParams }: PageProps<"/executive">) {
  await requireRole("ADMIN", "INSTITUTIONAL_RESEARCHER");
  const sp = await searchParams;
  const yearFilter = typeof sp?.year === "string" ? sp.year : undefined;

  const [enrollTrend, passTrend, finance, facultyRatio, risks, healthRows, accredRows] = await Promise.all([
    prisma.$queryRawUnsafe<{ academic_year: string; enrolled: number }[]>(
      `SELECT academic_year AS "academic_year", sum(enrolled_count)::int AS enrolled FROM vw_enrollment_term_summary GROUP BY academic_year ORDER BY academic_year`,
    ).catch(() => []),
    prisma.$queryRawUnsafe<{ academic_year: string; pass_rate: number | null }[]>(
      `SELECT academic_year AS "academic_year", avg(pass_rate)::float AS pass_rate FROM vw_grade_distribution GROUP BY academic_year ORDER BY academic_year`,
    ).catch(() => []),
    prisma.$queryRawUnsafe<{ assessed: string; collected: string; outstanding: string; collection_rate: number | null }[]>(
      `SELECT sum(assessed)::text AS assessed, sum(collected)::text AS collected, sum(outstanding)::text AS outstanding,
              CASE WHEN sum(assessed) > 0 THEN (sum(collected) / sum(assessed))::float END AS collection_rate
       FROM vw_finance_collections`,
    ).catch(() => []),
    (async () => {
      const [students, faculty] = await Promise.all([
        prisma.student.count({ where: { softDeleted: false, status: "ACTIVE" } }).catch(() => 0),
        prisma.faculty.count({ where: { isActive: true } }).catch(() => 0),
      ]);
      return { students, faculty, ratio: faculty ? (students / faculty).toFixed(1) : "—" };
    })(),
    Promise.all([
      prisma.earlyWarningAlert.count({ where: { resolvedAt: null } }).catch(() => 0),
      prisma.hold.count({ where: { releasedAt: null } }).catch(() => 0),
      prisma.disciplinaryCase.count({ where: { status: { in: ["OPEN", "HEARING_SCHEDULED", "APPEALED"] } } }).catch(() => 0),
      prisma.dsarRequest.count({ where: { status: "PENDING" } }).catch(() => 0),
      prisma.documentRequest.count({ where: { status: { in: ["PENDING", "PROCESSING"] } } }).catch(() => 0),
    ]).then(([warnings, holds, cases, dsars, docs]) => ({ warnings, holds, cases, dsars, docs })),
    prisma.$queryRawUnsafe<{
      program: string; cohort_size: number; retention_rate_y2: number | null; graduation_rate: number | null;
    }[]>(
      `SELECT program, sum(cohort_size)::int AS cohort_size,
              avg(retention_rate_y2)::float AS retention_rate_y2,
              avg(graduation_rate)::float AS graduation_rate
       FROM vw_retention_cohort GROUP BY program ORDER BY program`,
    ).catch(() => []),
    prisma.$queryRawUnsafe<{
      program: string | null; cycle_label: string; cycle_status: string; total_requirements: number;
      evidence_complete_or_better: number; days_to_visit: string | null;
    }[]>(
      `SELECT program, cycle_label, cycle_status, total_requirements, evidence_complete_or_better,
              (visit_at IS NOT NULL) AS has_visit, days_to_visit::text AS days_to_visit
       FROM vw_accreditation_progress ORDER BY visit_at NULLS LAST LIMIT 20`,
    ).catch(() => []),
  ]);

  const years = [...new Set(enrollTrend.map((r) => r.academic_year))].sort();
  const yearOptions = years.length ? years : ["2026-2027"];
  const activeYear = yearFilter && yearOptions.includes(yearFilter) ? yearFilter : yearOptions[yearOptions.length - 1]!;
  const fin = finance[0];
  const cell = (pct: number | string | null | undefined) => {
    const v = pct === null || pct === undefined ? null : Number(pct);
    if (v === null || Number.isNaN(v)) return <Badge variant="outline">—</Badge>;
    const rounded = Math.round(v * 100);
    return <Badge variant={rounded >= 80 ? "default" : rounded >= 60 ? "secondary" : "destructive"}>{rounded}%</Badge>;
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Executive Dashboard</h1>
        <form method="get" className="ml-auto flex items-end gap-2">
          <label className="block space-y-1 text-sm">Academic year
            <select name="year" defaultValue={activeYear} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
              {yearOptions.map((y) => <option key={y}>{y}</option>)}
            </select>
          </label>
          <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Apply</button>
        </form>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-md border p-3">
          <p className="text-2xl font-semibold">{facultyRatio.students.toLocaleString()}</p>
          <p className="text-sm text-muted-foreground">Active students · faculty:student {facultyRatio.ratio}:1</p>
        </div>
        <div className="rounded-md border p-3">
          <p className="text-2xl font-semibold">{fin?.collection_rate !== null && fin?.collection_rate !== undefined ? `${Math.round(Number(fin.collection_rate) * 100)}%` : "—"}</p>
          <p className="text-sm text-muted-foreground">Collection rate (all terms in warehouse)</p>
        </div>
        <div className="rounded-md border p-3">
          <p className="text-2xl font-semibold">{risks.warnings + risks.holds + risks.cases}</p>
          <p className="text-sm text-muted-foreground">Open risk indicators (warnings + holds + conduct cases)</p>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-md border p-3">
          <h2 className="mb-2 font-semibold">Enrollment trend</h2>
          <EnrollmentBarChart data={enrollTrend.map((r) => ({ label: r.academic_year, enrolled: Number(r.enrolled) }))} />
        </div>
        <div className="rounded-md border p-3">
          <h2 className="mb-2 font-semibold">Pass-rate trend</h2>
          <PassRateLineChart data={passTrend.filter((r) => r.pass_rate !== null).map((r) => ({ label: r.academic_year, passRate: Number(r.pass_rate) }))} />
        </div>
      </div>

      <div className="rounded-md border p-3">
        <h2 className="mb-2 font-semibold">Program Health Matrix</h2>
        <div className="overflow-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Program</th><th className="p-2">Cohort size</th><th className="p-2">Retention (Y2)</th><th className="p-2">Graduation</th><th className="p-2">Accreditation</th></tr></thead>
            <tbody>
              {healthRows.map((r) => {
                const accred = accredRows.find((a) => a.program === r.program);
                const pct = accred && accred.total_requirements ? Math.round((Number(accred.evidence_complete_or_better) / Number(accred.total_requirements)) * 100) : null;
                return (
                  <tr key={r.program} className="border-b last:border-0">
                    <td className="p-2 font-medium">{r.program}</td>
                    <td className="p-2">{r.cohort_size}</td>
                    <td className="p-2">{cell(r.retention_rate_y2)}</td>
                    <td className="p-2">{cell(r.graduation_rate)}</td>
                    <td className="p-2">{accred ? <Badge variant={accred.cycle_status === "ACCREDITED" ? "default" : "secondary"}>{accred.cycle_status.replace(/_/g, " ")} {pct !== null ? `· ${pct}%` : ""}</Badge> : <Badge variant="outline">no cycle</Badge>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {healthRows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No warehouse data yet — run Refresh warehouse from Datasets.</p>}
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-md border p-3 text-sm">
          <h2 className="mb-2 font-semibold">Accreditation readiness</h2>
          {accredRows.map((a, i) => {
            const pct = a.total_requirements ? Math.round((Number(a.evidence_complete_or_better) / Number(a.total_requirements)) * 100) : 0;
            return (
              <div key={i} className="flex items-center gap-2 border-b py-1.5 last:border-0">
                <span className="font-medium">{a.cycle_label}</span>
                <span className="text-muted-foreground">{pct}% complete{a.days_to_visit ? ` · visit in ${Math.max(0, Math.ceil(Number(a.days_to_visit) / 86400000))}d` : ""}</span>
                <Badge className="ml-auto" variant="outline">{a.cycle_status}</Badge>
              </div>
            );
          })}
          {accredRows.length === 0 && <p className="text-muted-foreground">No accreditation cycles.</p>}
        </div>
        <div className="rounded-md border p-3 text-sm">
          <h2 className="mb-2 font-semibold">Risk indicators</h2>
          <ul className="space-y-1">
            <li className="flex justify-between border-b py-1"><span>Active early-warning alerts</span><Badge variant={risks.warnings ? "destructive" : "default"}>{risks.warnings}</Badge></li>
            <li className="flex justify-between border-b py-1"><span>Active holds</span><Badge variant={risks.holds ? "destructive" : "default"}>{risks.holds}</Badge></li>
            <li className="flex justify-between border-b py-1"><span>Open disciplinary cases</span><Badge variant={risks.cases ? "destructive" : "default"}>{risks.cases}</Badge></li>
            <li className="flex justify-between border-b py-1"><span>Unresolved DSARs</span><Badge variant={risks.dsars ? "secondary" : "default"}>{risks.dsars}</Badge></li>
            <li className="flex justify-between py-1"><span>Overdue document requests</span><Badge variant={risks.docs ? "secondary" : "default"}>{risks.docs}</Badge></li>
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">Financial snapshot: assessed PHP {fin ? Number(fin.assessed).toLocaleString() : "—"} · collected PHP {fin ? Number(fin.collected).toLocaleString() : "—"} · outstanding PHP {fin ? Number(fin.outstanding).toLocaleString() : "—"}</p>
        </div>
      </div>
    </section>
  );
}

export default function ExecutiveDashboardPage(props: Parameters<typeof ExecutiveDashboardPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ExecutiveDashboardPageContent {...props} />
    </Suspense>
  );
}
