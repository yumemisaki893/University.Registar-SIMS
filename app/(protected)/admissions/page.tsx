import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

const FUNNEL: [string, string[]][] = [
  ["Submitted", ["SUBMITTED", "UNDER_REVIEW", "DOCUMENTS_INCOMPLETE"]],
  ["Exam scheduled", ["EXAM_SCHEDULED"]],
  ["Exam completed", ["EXAM_COMPLETED"]],
  ["Interview scheduled", ["INTERVIEW_SCHEDULED"]],
  ["Interview completed", ["INTERVIEW_COMPLETED"]],
  ["For decision", ["FOR_DECISION"]],
  ["Offer issued", ["OFFER_ISSUED"]],
  ["Accepted", ["OFFER_ACCEPTED", "ADMITTED"]],
  ["Converted", ["CONVERTED"]],
];

async function AdmissionsContent() {
  const user = await requireRole("ADMIN", "ADMISSIONS_OFFICER", "ADMISSIONS_EVALUATOR", "REGISTRAR");
  const cycles = await prisma.applicationCycle.findMany({ where: { isActive: true }, orderBy: { opensAt: "desc" }, take: 5 });
  const cycle = cycles[0];
  const baseWhere = cycle && user.role !== "ADMISSIONS_EVALUATOR" ? { cycleId: cycle.id } : {};
  const [counts, statusGroups] = await Promise.all([
    prisma.application.groupBy({ by: ["status"], where: baseWhere, _count: { _all: true } }),
    prisma.application.groupBy({ by: ["status"], where: baseWhere, _count: { _all: true } }),
  ]);
  void statusGroups;
  const byStatus = new Map(counts.map((r) => [r.status, r._count._all]));
  const total = [...byStatus.values()].reduce((a, b) => a + b, 0);
  const funnelRows = await Promise.all(FUNNEL.map(async ([label, statuses]) => ({
    label,
    count: await prisma.application.count({ where: { ...baseWhere, status: { in: statuses as never } } }),
  })));
  const maxFunnel = Math.max(1, ...funnelRows.map((r) => r.count));

  const cards: [string, number, string][] = [
    ["Submitted this cycle", byStatus.get("SUBMITTED") ?? 0, "/admissions/applications?status=SUBMITTED"],
    ["Under review", byStatus.get("UNDER_REVIEW") ?? 0, "/admissions/applications?status=UNDER_REVIEW"],
    ["Pending decisions", byStatus.get("FOR_DECISION") ?? 0, "/admissions/decisions"],
    ["Offers issued", byStatus.get("OFFER_ISSUED") ?? 0, "/admissions/offers"],
    ["Accepted", (byStatus.get("OFFER_ACCEPTED") ?? 0) + (byStatus.get("ADMITTED") ?? 0), "/admissions/conversion"],
    ["Declined", byStatus.get("OFFER_DECLINED") ?? 0, "/admissions/offers"],
    ["Waitlisted", byStatus.get("WAITLISTED") ?? 0, "/admissions/waitlist"],
    ["Converted", byStatus.get("CONVERTED") ?? 0, "/admissions/reports"],
  ];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Admissions</h1>
        {cycle && <Badge variant="outline">{cycle.code} · {total} applications</Badge>}
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        {cards.map(([label, n, href]) => (
          <Link key={label} href={href} className="rounded-md border p-3 hover:bg-accent">
            <p className="text-2xl font-semibold">{n}</p>
            <p className="text-sm text-muted-foreground">{label}</p>
          </Link>
        ))}
      </div>
      <div className="rounded-md border p-4">
        <h2 className="mb-3 font-semibold">Funnel — {cycle?.code ?? "all cycles"}</h2>
        <div className="space-y-1.5">
          {funnelRows.map((r) => (
            <div key={r.label} className="flex items-center gap-3 text-sm">
              <span className="w-44 shrink-0">{r.label}</span>
              <div className="h-5 flex-1 rounded bg-muted">
                <div className="h-full rounded bg-primary" style={{ width: `${Math.round((r.count / maxFunnel) * 100)}%` }} aria-label={`${r.label}: ${r.count}`} />
              </div>
              <span className="w-10 text-right font-medium">{r.count}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        {[
          ["/admissions/cycles", "Cycles"], ["/admissions/slots", "Program slots"],
          ["/admissions/applications", "Applications"], ["/admissions/exams", "Exams"],
          ["/admissions/interviews", "Interviews"], ["/admissions/decisions", "Decisions"],
          ["/admissions/offers", "Offers"], ["/admissions/waitlist", "Waitlist"],
          ["/admissions/conversion", "Conversion queue"], ["/admissions/reports", "Reports"],
        ].map(([href, label]) => (
          <Link key={href} href={href} className="rounded-md border px-3 py-1.5 hover:bg-accent">{label}</Link>
        ))}
      </div>
    </section>
  );
}

export default function AdmissionsLandingPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AdmissionsContent />
    </Suspense>
  );
}
