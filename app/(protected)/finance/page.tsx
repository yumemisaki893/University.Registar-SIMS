import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { formatCurrency } from "@/lib/finance/money";
import { getReceivablesAging } from "@/lib/finance/receivables";

async function FinanceContent() {
  await requireRole("FINANCE", "ADMIN", "REGISTRAR");
  const activeTerm = await prisma.term.findFirst({ where: { active: true } });
  const [assessedAgg, paidAgg, holdsCount, grantsAgg, pendingLiquidations, byProgram, byMethod, aging] = await Promise.all([
    prisma.feeAssessment.aggregate({ where: { status: { not: "CANCELLED" }, ...(activeTerm ? { termId: activeTerm.id } : {}) }, _sum: { totalAssessed: true } }),
    prisma.payment.aggregate({ where: { voidedAt: null, ...(activeTerm ? { assessment: { termId: activeTerm.id } } : {}) }, _sum: { amount: true } }),
    prisma.hold.count({ where: { type: "FINANCIAL", severity: "BLOCKING", releasedAt: null } }),
    prisma.scholarshipGrant.aggregate({ where: { status: "DISBURSED" }, _sum: { disbursedAmount: true } }),
    prisma.scholarshipGrant.count({ where: { status: "DISBURSED" } }),
    prisma.feeAssessment.groupBy({ by: ["termId"], where: { status: { not: "CANCELLED" } }, _sum: { totalAssessed: true, amountPaid: true } }),
    prisma.payment.groupBy({ by: ["method"], where: { voidedAt: null }, _sum: { amount: true } }),
    getReceivablesAging(),
  ]);
  void byProgram;
  const outstanding = (assessedAgg._sum.totalAssessed ?? 0).toString();

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Finance Dashboard{activeTerm ? ` — ${activeTerm.code}` : ""}</h1>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-md border p-4"><p className="text-sm text-muted-foreground">Total assessed (term)</p><p className="text-2xl font-semibold">{formatCurrency((assessedAgg._sum.totalAssessed ?? 0).toString())}</p></div>
        <div className="rounded-md border p-4"><p className="text-sm text-muted-foreground">Collected (term)</p><p className="text-2xl font-semibold">{formatCurrency((paidAgg._sum.amount ?? 0).toString())}</p></div>
        <div className="rounded-md border p-4"><p className="text-sm text-muted-foreground">Students with financial holds</p><p className="text-2xl font-semibold">{holdsCount}</p></div>
        <div className="rounded-md border p-4"><p className="text-sm text-muted-foreground">Scholarships disbursed (all)</p><p className="text-2xl font-semibold">{formatCurrency((grantsAgg._sum.disbursedAmount ?? 0).toString())}</p></div>
        <div className="rounded-md border p-4"><p className="text-sm text-muted-foreground">Pending liquidations</p><p className="text-2xl font-semibold">{pendingLiquidations}</p></div>
        <div className="rounded-md border p-4"><p className="text-sm text-muted-foreground">Outstanding (all terms)</p><p className="text-2xl font-semibold">{formatCurrency(aging.totalOutstanding)}</p></div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-md border p-3">
          <p className="font-medium">Collections by payment method</p>
          <ul className="mt-1 space-y-1 text-sm">
            {byMethod.map((m) => <li key={m.method} className="flex justify-between"><span>{m.method}</span><span>{formatCurrency((m._sum.amount ?? 0).toString())}</span></li>)}
          </ul>
        </div>
        <div className="rounded-md border p-3">
          <p className="font-medium">Aging of receivables</p>
          <ul className="mt-1 space-y-1 text-sm">
            {aging.buckets.map((b) => <li key={b.label} className="flex justify-between"><span>{b.label}</span><span>{b.count} · {formatCurrency(b.amount)}</span></li>)}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">Assessed total (term filter): {formatCurrency(outstanding)} · <Link className="underline" href="/finance/receivables">Full aging report</Link></p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        <Link className="underline" href="/finance/assessments">Assessments</Link>
        <Link className="underline" href="/finance/payments">Payments ledger</Link>
        <Link className="underline" href="/finance/grants">Scholarship grants</Link>
        <Link className="underline" href="/finance/ched-grants">CHED grants</Link>
      </div>
    </section>
  );
}

export default function FinanceDashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <FinanceContent />
    </Suspense>
  );
}
