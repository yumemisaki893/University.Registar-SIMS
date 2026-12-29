import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { getProgramBoardPerformance } from "@/lib/licensure/tracking";
import { ExternalProviderForm, VerifyProviderButton } from "@/components/continuing/forms";


function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2 rounded-md border p-4">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </div>
  );
}

async function CEReportsPageContent() {
  await requireRole("CE_ADMINISTRATOR", "PRC_LIAISON", "BOARD_REVIEW_COORDINATOR", "ADMIN", "INSTITUTIONAL_RESEARCHER");
  const [programs, offerings, cpdByProfession, licensurePrograms, eteeapApps, providers, renewalSoon] = await Promise.all([
    prisma.continuingEducationProgram.findMany({ include: { offerings: { select: { enrolledCount: true, enrollments: { select: { status: true, feedbackScore: true } } } } } }).catch(() => []),
    prisma.cPEOffering.count().catch(() => 0),
    prisma.cPDRecord.groupBy({ by: ["prcProfession", "unitType", "verified"], _sum: { units: true }, _count: true }).catch(() => []),
    prisma.licensureProgram.findMany({ where: { isActive: true } }).catch(() => []),
    prisma.eTEEAPApplication.findMany({ select: { status: true, targetProgram: true, decisionRecord: { select: { approvedCredits: true } } } }).catch(() => []),
    prisma.externalCPDProvider.findMany({ orderBy: { name: "asc" } }).catch(() => []),
    prisma.continuingEducationStudent.findMany({
      // eslint-disable-next-line react-hooks/purity -- server component snapshot of now
      where: { prcLicenseExpiresAt: { lte: new Date(Date.now() + 180 * 86400000), gte: new Date() } },
      take: 100,
      select: { firstName: true, lastName: true, ceStudentNumber: true, prcLicenseType: true, prcLicenseExpiresAt: true },
    }).catch(() => []),
  ]);
  const boardPerf = await Promise.all(licensurePrograms.map((p) => getProgramBoardPerformance(p.id).catch(() => null)));
  const eteeapByStatus = new Map<string, number>();
  for (const a of eteeapApps) eteeapByStatus.set(a.status, (eteeapByStatus.get(a.status) ?? 0) + 1);
  const avgApproved = eteeapApps.filter((a) => a.decisionRecord).length
    ? Math.round((eteeapApps.reduce((acc, a) => acc + (a.decisionRecord?.approvedCredits ?? 0), 0) / Math.max(1, eteeapApps.filter((a) => a.decisionRecord).length)) * 10) / 10
    : null;

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">CE Reports</h1>
      <p className="text-sm text-muted-foreground">PRC CPD reporting is manual-export based (PRC has no public API) — generate per-learner CSV reports from the CE student portal and upload to the PRC portal.</p>

      <Section title="CPD Program Performance">
        {programs.map((p) => {
          const enrollments = p.offerings.flatMap((o) => o.enrollments);
          const completed = enrollments.filter((e) => e.status === "COMPLETED").length;
          const rated = enrollments.filter((e) => e.feedbackScore !== null);
          const avgFeedback = rated.length ? Math.round((rated.reduce((a, e) => a + (e.feedbackScore ?? 0), 0) / rated.length) * 100) / 100 : null;
          return (
            <p key={p.id} className="text-sm">{p.code} — {enrollments.length} enrollments · {completed} completed ({enrollments.length ? Math.round((completed / enrollments.length) * 100) : 0}%) · avg feedback {avgFeedback ?? "—"} · {Number(p.cpdUnits)} CPD units/program · {p.offerings.length} offerings</p>
          );
        })}
        {programs.length === 0 && <p className="text-sm text-muted-foreground">No programs.</p>}
      </Section>

      <Section title="CPD Unit Distribution (verified vs unverified)">
        {cpdByProfession.map((g, i) => (
          <p key={i} className="text-sm">{g.prcProfession} · {g.unitType ?? "—"} · {g.verified ? "VERIFIED" : "unverified"}: {g._count} records, {Number(g._sum.units ?? 0)} units</p>
        ))}
        {cpdByProfession.length === 0 && <p className="text-sm text-muted-foreground">No CPD records.</p>}
      </Section>

      <Section title="Board Performance">
        {licensurePrograms.map((p, i) => {
          const perf = boardPerf[i] as { attempts?: number; passed?: number; passingRate?: number | null; firstTimeTakers?: {passingRate: number | null}; repeaters?: {passingRate: number | null} } | null;
          return <p key={p.id} className="text-sm">{p.prcExamName}: {perf?.passed ?? 0}/{perf?.attempts ?? 0} ({perf?.passingRate ?? "—"}%) · first-time {perf?.firstTimeTakers?.passingRate ?? "—"}% · repeaters {perf?.repeaters?.passingRate ?? "—"}%</p>;
        })}
        {licensurePrograms.length === 0 && <p className="text-sm text-muted-foreground">No licensure programs.</p>}
      </Section>

      <Section title="ETEEAP Throughput">
        <p className="text-sm">Applications: {eteeapApps.length} · Offerings total: {offerings}</p>
        {[...eteeapByStatus.entries()].map(([s, n]) => <p key={s} className="text-sm">{s.replace(/_/g, " ")}: {n}</p>)}
        <p className="text-sm">Average approved credits (decided): {avgApproved ?? "—"}</p>
      </Section>

      <Section title="External CPD Providers">
        <ExternalProviderForm />
        {providers.map((p) => (
          <p key={p.id} className="flex flex-wrap items-center gap-2 text-sm">{p.name} — {p.isVerified ? "VERIFIED" : "UNVERIFIED"}{p.prcAccreditationNumber ? ` · PRC ${p.prcAccreditationNumber}` : ""}{p.prcAccreditedUntil ? ` until ${p.prcAccreditedUntil.toISOString().slice(0, 10)}` : ""} {!p.isVerified && <VerifyProviderButton id={p.id} />}</p>
        ))}
        {providers.length === 0 && <p className="text-sm text-muted-foreground">No providers.</p>}
      </Section>

      <Section title="PRC Renewal Forecast (license expires within 180 days)">
        {renewalSoon.map((s) => (
          <p key={s.ceStudentNumber} className="text-sm">{s.lastName}, {s.firstName} ({s.ceStudentNumber}) — {s.prcLicenseType ?? "—"} expires {s.prcLicenseExpiresAt?.toISOString().slice(0, 10)}</p>
        ))}
        {renewalSoon.length === 0 && <p className="text-sm text-muted-foreground">No licenses expiring within 180 days.</p>}
      </Section>
    </section>
  );
}

export default function CEReportsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CEReportsPageContent />
    </Suspense>
  );
}
