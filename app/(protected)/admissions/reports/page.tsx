import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { Badge } from "@/components/ui/badge";

const esc = (v: unknown) => {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

async function AdmissionsReportsPageContent({ searchParams }: PageProps<"/admissions/reports">) {
  const user = await requireRole("ADMIN", "ADMISSIONS_OFFICER", "REGISTRAR");
  const sp = await searchParams;
  const tab = typeof sp?.tab === "string" ? sp.tab : "funnel";

  const cycles = await prisma.applicationCycle.findMany({ orderBy: { opensAt: "desc" }, select: { id: true, code: true, academicYear: true } });
  const cycleId = typeof sp?.cycleId === "string" ? sp.cycleId : cycles[0]?.id;

  async function funnelRows() {
    const statuses: [string, string][] = [
      ["Submitted", "SUBMITTED"], ["Under review", "UNDER_REVIEW"], ["Docs incomplete", "DOCUMENTS_INCOMPLETE"],
      ["Exam scheduled", "EXAM_SCHEDULED"], ["Exam completed", "EXAM_COMPLETED"],
      ["Interview scheduled", "INTERVIEW_SCHEDULED"], ["Interview completed", "INTERVIEW_COMPLETED"],
      ["For decision", "FOR_DECISION"], ["Waitlisted", "WAITLISTED"], ["Offer issued", "OFFER_ISSUED"],
      ["Accepted", "OFFER_ACCEPTED"], ["Declined", "OFFER_DECLINED"], ["Expired", "OFFER_EXPIRED"],
      ["Admitted", "ADMITTED"], ["Rejected", "REJECTED"], ["Withdrawn", "WITHDRAWN"], ["Converted", "CONVERTED"], ["Draft", "DRAFT"],
    ];
    const byProgram = await prisma.application.groupBy({
      by: ["program", "status"],
      where: { ...(cycleId ? { cycleId } : {}) },
      _count: { _all: true },
    });
    const programs = [...new Set(byProgram.map((r) => r.program))].sort();
    const rows = programs.map((p) => {
      const m = new Map(byProgram.filter((r) => r.program === p).map((r) => [r.status, r._count._all]));
      return { program: p, counts: Object.fromEntries(statuses.map(([_, s]) => [s, m.get(s as never) ?? 0])), total: [...m.values()].reduce((a, b) => a + b, 0) };
    });
    const csv = [
      ["program", ...statuses.map(([, s]) => s), "total"].join(","),
      ...rows.map((r) => [r.program, ...statuses.map(([, s]) => r.counts[s] ?? 0), r.total].map(esc).join(",")),
    ].join("\n");
    return { statuses, rows, csv };
  }

  async function yieldRows() {
    const grouped = await prisma.application.groupBy({
      by: ["program"],
      where: { ...(cycleId ? { cycleId } : {}) },
      _count: { _all: true },
    });
    const rows = [];
    for (const g of grouped) {
      const [offered, accepted, converted] = await Promise.all([
        prisma.application.count({ where: { program: g.program, ...(cycleId ? { cycleId } : {}), offer: { isNot: null } } }),
        prisma.application.count({ where: { program: g.program, ...(cycleId ? { cycleId } : {}), status: { in: ["OFFER_ACCEPTED", "ADMITTED", "CONVERTED"] } } }),
        prisma.application.count({ where: { program: g.program, ...(cycleId ? { cycleId } : {}), status: "CONVERTED" } }),
      ]);
      rows.push({ program: g.program, applicants: g._count._all, offered, accepted, converted });
    }
    return rows;
  }

  async function sourceRows() {
    const campaigns = await prisma.applicantCampaign.groupBy({ by: ["source"], _count: { _all: true } });
    const rows = [];
    for (const c of campaigns) {
      const converted = await prisma.applicant.count({
        where: { campaignSource: { source: c.source }, conversionStudentId: { not: null } },
      }).catch(() => 0);
      rows.push({ source: c.source, applicants: c._count._all, converted, rate: c._count._all ? Math.round((converted / c._count._all) * 100) : 0 });
    }
    return rows.sort((a, b) => b.applicants - a.applicants);
  }

  async function geoRows() {
    return prisma.applicant.groupBy({ by: ["region"], _count: { _all: true }, orderBy: { _count: { region: "desc" } } });
  }

  async function interviewDist() {
    return prisma.interview.groupBy({
      by: ["recommendation"],
      where: { application: { ...(cycleId ? { cycleId } : {}) } },
      _count: { _all: true },
    });
  }

  async function scoreDist() {
    const exams = await prisma.entranceExam.findMany({
      where: { ...(cycleId ? { cycleId } : {}) },
      include: { scores: { select: { totalScore: true, application: { select: { program: true } } } } },
    });
    return exams.map((e) => {
      const bands = { belowPassing: 0, passing: 0, high: 0 };
      for (const s of e.scores) {
        if (s.totalScore < e.passingScore) bands.belowPassing++;
        else if (s.totalScore < e.passingScore + (e.maxScore - e.passingScore) / 2) bands.passing++;
        else bands.high++;
      }
      return { exam: e.name, program: e.scores[0]?.application.program ?? "—", ...bands, total: e.scores.length };
    });
  }

  async function chedRows() {
    return prisma.application.groupBy({
      by: ["program", "applicantType"],
      where: { ...(cycleId ? { cycleId } : {}) },
      _count: { _all: true },
    });
  }

  async function conversionAudit() {
    return prisma.applicantConversion.findMany({
      orderBy: { convertedAt: "desc" }, take: 100,
      include: { application: { select: { applicationNumber: true } }, student: { select: { studentId: true } } },
    });
  }

  const TABS = [
    ["funnel", "Funnel"], ["yield", "Yield"], ["source", "Source"], ["scores", "Exam Scores"],
    ["interviews", "Interviews"], ["geo", "Geography"], ["ched", "CHED Stats"], ["conversions", "Conversion Audit"],
  ] as const;

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Admissions Reports</h1>
      <div className="flex flex-wrap gap-1">
        {TABS.map(([k, label]) => (
          <a key={k} href={`/admissions/reports?tab=${k}${cycleId ? `&cycleId=${cycleId}` : ""}`} className={`rounded-md border px-3 py-1.5 text-sm ${tab === k ? "bg-primary text-primary-foreground" : "hover:bg-accent"}`}>{label}</a>
        ))}
      </div>
      <form method="get" className="flex items-end gap-2">
        <input type="hidden" name="tab" value={tab} />
        <label className="block space-y-1 text-sm">Cycle
          <select name="cycleId" defaultValue={cycleId ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            {cycles.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
          </select>
        </label>
        <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Apply</button>
      </form>

      {tab === "funnel" && <FunnelTab load={funnelRows} />}
      {tab === "yield" && <YieldTab load={yieldRows} />}
      {tab === "source" && <SourceTab load={sourceRows} />}
      {tab === "geo" && <GeoTab load={geoRows} />}
      {tab === "interviews" && <InterviewTab load={interviewDist} />}
      {tab === "scores" && <ScoresTab load={scoreDist} />}
      {tab === "ched" && <ChedTab load={chedRows} userId={user.id} />}
      {tab === "conversions" && <ConversionsTab load={conversionAudit} />}
    </section>
  );
}

async function FunnelTab({ load }: { load: () => Promise<{ statuses: [string, string][]; rows: { program: string; counts: Record<string, number>; total: number }[]; csv: string }> }) {
  const { statuses, rows, csv } = await load();
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="admissions-funnel.csv">Export CSV</a>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Program</th>{statuses.map(([label]) => <th key={label} className="p-2">{label}</th>)}<th className="p-2">Total</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.program} className="border-b last:border-0">
                <td className="p-2 font-medium">{r.program}</td>
                {statuses.map(([, s]) => <td key={s} className="p-2">{r.counts[s] ?? 0}</td>)}
                <td className="p-2">{r.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No applications.</p>}
      </div>
    </div>
  );
}

async function YieldTab({ load }: { load: () => Promise<{ program: string; applicants: number; offered: number; accepted: number; converted: number }[]> }) {
  const rows = await load();
  return (
    <div className="overflow-auto rounded-md border">
      <table className="w-full text-sm">
        <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Program</th><th className="p-2">Applicants</th><th className="p-2">Offered</th><th className="p-2">Accepted</th><th className="p-2">Converted</th><th className="p-2">Yield</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.program} className="border-b last:border-0">
              <td className="p-2 font-medium">{r.program}</td><td className="p-2">{r.applicants}</td><td className="p-2">{r.offered}</td><td className="p-2">{r.accepted}</td><td className="p-2">{r.converted}</td>
              <td className="p-2">{r.offered ? `${Math.round((r.accepted / r.offered) * 100)}%` : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No data.</p>}
    </div>
  );
}

async function SourceTab({ load }: { load: () => Promise<{ source: string; applicants: number; converted: number; rate: number }[]> }) {
  const rows = await load();
  return (
    <div className="overflow-auto rounded-md border">
      <table className="w-full text-sm">
        <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Source</th><th className="p-2">Applicants</th><th className="p-2">Converted</th><th className="p-2">Conversion rate</th></tr></thead>
        <tbody>
          {rows.map((r) => <tr key={r.source} className="border-b last:border-0"><td className="p-2">{r.source}</td><td className="p-2">{r.applicants}</td><td className="p-2">{r.converted}</td><td className="p-2">{r.rate}%</td></tr>)}
        </tbody>
      </table>
      {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No campaign data.</p>}
    </div>
  );
}

async function GeoTab({ load }: { load: () => Promise<{ region: string; _count: { _all: number } }[]> }) {
  const rows = await load();
  return (
    <div className="overflow-auto rounded-md border">
      <table className="w-full text-sm">
        <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Region</th><th className="p-2">Applicants</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.region} className="border-b last:border-0"><td className="p-2">{r.region}</td><td className="p-2">{r._count._all}</td></tr>)}</tbody>
      </table>
      {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No applicants.</p>}
    </div>
  );
}

async function InterviewTab({ load }: { load: () => Promise<{ recommendation: string | null; _count: { _all: number } }[]> }) {
  const rows = await load();
  return (
    <div className="overflow-auto rounded-md border">
      <table className="w-full text-sm">
        <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Recommendation</th><th className="p-2">Count</th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={`${r.recommendation ?? "none"}-${i}`} className="border-b last:border-0"><td className="p-2">{r.recommendation ?? "(none)"}</td><td className="p-2">{r._count._all}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

async function ScoresTab({ load }: { load: () => Promise<{ exam: string; program: string; belowPassing: number; passing: number; high: number; total: number }[]> }) {
  const rows = await load();
  return (
    <div className="overflow-auto rounded-md border">
      <table className="w-full text-sm">
        <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Exam</th><th className="p-2">Program</th><th className="p-2">Below passing</th><th className="p-2">Passing band</th><th className="p-2">High band</th><th className="p-2">Total</th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-b last:border-0"><td className="p-2">{r.exam}</td><td className="p-2">{r.program}</td><td className="p-2">{r.belowPassing}</td><td className="p-2">{r.passing}</td><td className="p-2">{r.high}</td><td className="p-2">{r.total}</td></tr>)}</tbody>
      </table>
      {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No exams.</p>}
    </div>
  );
}

async function ChedTab({ load, userId }: { load: () => Promise<{ program: string; applicantType: string; _count: { _all: number } }[]>; userId: string }) {
  const rows = await load();
  const enrolled = await prisma.application.count({ where: { status: "CONVERTED" } }).catch(() => 0);
  const admitted = await prisma.application.count({ where: { status: { in: ["OFFER_ACCEPTED", "ADMITTED", "CONVERTED"] } } }).catch(() => 0);
  const csv = [
    "program,applicant_type,total_applicants,admitted_total,enrolled_total",
    ...rows.map((r) => [esc(r.program), esc(r.applicantType), r._count._all, admitted, enrolled].join(",")),
  ].join("\n");
  const json = JSON.stringify({ exportedAt: new Date().toISOString(), rows: rows.map((r) => ({ program: r.program, applicantType: r.applicantType, applicants: r._count._all })), admittedTotal: admitted, enrolledTotal: enrolled }, null, 2);
  await writeAudit({ actorId: userId, action: "report.admissions.ched.export", entityType: "Application", entityId: null, after: { rows: rows.length } }).catch(() => undefined);
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="ched-admissions.csv">Export CSV</a>
        <a className="inline-flex h-9 items-center rounded-md border px-4 text-sm" href={`data:application/json;charset=utf-8,${encodeURIComponent(json)}`} download="ched-admissions.json">Export JSON</a>
        <Badge variant="outline">CHED HEMIS-aligned columns</Badge>
      </div>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Program</th><th className="p-2">Applicant type</th><th className="p-2">Total applicants</th><th className="p-2">Admitted (all)</th><th className="p-2">Enrolled/converted (all)</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b last:border-0"><td className="p-2">{r.program}</td><td className="p-2">{r.applicantType}</td><td className="p-2">{r._count._all}</td><td className="p-2">{admitted}</td><td className="p-2">{enrolled}</td></tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No data.</p>}
      </div>
    </div>
  );
}

async function ConversionsTab({ load }: { load: () => Promise<{ id: string; convertedAt: Date; reversedAt: Date | null; student: { studentId: string }; application: { applicationNumber: string } }[]> }) {
  const rows = await load();
  return (
    <div className="overflow-auto rounded-md border">
      <table className="w-full text-sm">
        <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Application</th><th className="p-2">Student ID</th><th className="p-2">Converted at</th><th className="p-2">Status</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b last:border-0">
              <td className="p-2">{r.application.applicationNumber}</td><td className="p-2">{r.student.studentId}</td>
              <td className="p-2">{r.convertedAt.toISOString().slice(0, 16).replace("T", " ")}</td>
              <td className="p-2">{r.reversedAt ? <Badge variant="destructive">reversed</Badge> : <Badge>converted</Badge>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No conversions yet.</p>}
    </div>
  );
}

export default function AdmissionsReportsPage(props: Parameters<typeof AdmissionsReportsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AdmissionsReportsPageContent {...props} />
    </Suspense>
  );
}
