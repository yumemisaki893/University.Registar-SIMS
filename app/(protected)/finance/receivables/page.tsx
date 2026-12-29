import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { formatCurrency } from "@/lib/finance/money";
import { getReceivablesAging } from "@/lib/finance/receivables";

async function ReceivablesPageContent() {
  await requireRole("FINANCE", "ADMIN", "REGISTRAR");
  const [aging, rows] = await Promise.all([
    getReceivablesAging(),
    prisma.feeAssessment.groupBy({
      by: ["status"],
      where: { balance: { gt: 0 } },
      _sum: { balance: true },
      _count: { _all: true },
    }),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Receivables Aging</h1>
      <p className="text-sm text-muted-foreground">Total outstanding {formatCurrency(aging.totalOutstanding)} (cached; invalidated on payment/assessment mutations).</p>
      <div className="grid gap-3 sm:grid-cols-4">
        {aging.buckets.map((b) => (
          <div key={b.label} className="rounded-md border p-4">
            <p className="text-sm text-muted-foreground">{b.label}</p>
            <p className="text-xl font-semibold">{formatCurrency(b.amount)}</p>
            <p className="text-xs text-muted-foreground">{b.count} assessment(s)</p>
          </div>
        ))}
      </div>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Status</th><th className="p-2">Assessments</th><th className="p-2">Outstanding</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.status} className="border-b last:border-0"><td className="p-2">{r.status}</td><td className="p-2">{r._count._all}</td><td className="p-2">{formatCurrency((r._sum.balance ?? 0).toString())}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function ReceivablesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ReceivablesPageContent />
    </Suspense>
  );
}
