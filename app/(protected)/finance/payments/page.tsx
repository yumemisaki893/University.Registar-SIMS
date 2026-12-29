import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/finance/money";
import { VoidPaymentButton } from "@/components/finance/finance-clients";

async function PaymentsLedgerPageContent({ searchParams }: PageProps<"/finance/payments">) {
  await requireRole("FINANCE", "ADMIN", "REGISTRAR");
  const sp = await searchParams;
  const method = typeof sp?.method === "string" ? sp.method : undefined;
  const voided = typeof sp?.voided === "string" ? sp.voided : undefined;
  const rows = await prisma.payment.findMany({
    where: {
      ...(method ? { method: method as never } : {}),
      ...(voided === "1" ? { voidedAt: { not: null } } : voided === "0" ? { voidedAt: null } : {}),
    },
    orderBy: { paidAt: "desc" },
    take: 500,
    include: { student: { select: { studentId: true, firstName: true, lastName: true } } },
  });
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [
    "paidAt,referenceNumber,studentId,studentName,method,gatewayProvider,amount,voidedAt",
    ...rows.map((r) => [r.paidAt.toISOString(), r.referenceNumber, r.student?.studentId ?? "(applicant)", r.student ? `${r.student.lastName}, ${r.student.firstName}` : "Applicant", r.method, r.gatewayProvider ?? "", r.amount.toFixed(2), r.voidedAt?.toISOString() ?? ""].map(esc).join(",")),
  ].join("\n");

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Payments Ledger</h1>
        <a className="ml-auto inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="payments.csv">Export CSV</a>
      </div>
      <form method="get" className="flex flex-wrap items-end gap-2">
        <label className="block space-y-1 text-sm">Method
          <select name="method" defaultValue={method ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="">All</option>
            {["CASH", "CHECK", "BANK_TRANSFER", "GCASH", "MAYA", "CREDIT_CARD", "DEBIT_CARD", "ONLINE_GATEWAY", "SCHOLARSHIP_CREDIT", "OTHER"].map((m) => <option key={m}>{m}</option>)}
          </select>
        </label>
        <label className="block space-y-1 text-sm">Voided
          <select name="voided" defaultValue={voided ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="">All</option><option value="0">active</option><option value="1">voided only</option>
          </select>
        </label>
        <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Filter</button>
      </form>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground"><th className="p-2">Date</th><th className="p-2">Reference</th><th className="p-2">Student</th><th className="p-2">Method</th><th className="p-2">Amount</th><th className="p-2">Status</th><th className="p-2">Action</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="p-2">{r.paidAt.toISOString().slice(0, 10)}</td>
                <td className="p-2 font-mono text-xs">{r.referenceNumber}</td>
                <td className="p-2">{r.student ? `${r.student.lastName}, {r.student.firstName} ({r.student.studentId})` : "Applicant"}</td>
                <td className="p-2">{r.method}{r.gatewayProvider ? ` · ${r.gatewayProvider}` : ""}</td>
                <td className="p-2">{formatCurrency(r.amount.toFixed(2))}</td>
                <td className="p-2">{r.voidedAt ? <Badge variant="destructive">VOIDED</Badge> : <Badge variant="outline">recorded</Badge>}</td>
                <td className="p-2">{!r.voidedAt && <VoidPaymentButton paymentId={r.id} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No payments match.</p>}
      </div>
    </section>
  );
}

export default function PaymentsLedgerPage(props: Parameters<typeof PaymentsLedgerPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <PaymentsLedgerPageContent {...props} />
    </Suspense>
  );
}
