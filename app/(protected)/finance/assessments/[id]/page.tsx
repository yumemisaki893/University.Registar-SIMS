import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/finance/money";
import { AssessButton, InstallmentForm, ReceiptButtons, RecordPaymentForm, VoidAssessmentButton, VoidPaymentButton } from "@/components/finance/finance-clients";

async function AssessmentDetailPageContent({ params }: PageProps<"/finance/assessments/[id]">) {
  await requireRole("FINANCE", "ADMIN", "REGISTRAR");
  const { id } = await params;
  const a = await prisma.feeAssessment.findUnique({
    where: { id },
    include: {
      student: true,
      term: true,
      payments: { orderBy: { paidAt: "desc" } },
      installments: { orderBy: { sequence: "asc" } },
    },
  });
  if (!a) return <p className="text-sm text-destructive">Assessment not found.</p>;
  const lines = (a.lineItemsJson as { label?: string; code?: string; amount?: string; kind?: string }[] | null) ?? [];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{a.student.lastName}, {a.student.firstName} — {a.term.code}</h1>
        <Badge>{a.status}</Badge>
        <span className="ml-auto inline-flex gap-2">
          <ReceiptButtons assessmentId={a.id} />
          <AssessButton studentId={a.studentId} termId={a.termId} />
          {a.status !== "CANCELLED" && <VoidAssessmentButton assessmentId={a.id} />}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-md border p-3"><p className="text-sm text-muted-foreground">Tuition</p><p className="font-semibold">{formatCurrency(a.tuitionAmount.toFixed(2))}</p></div>
        <div className="rounded-md border p-3"><p className="text-sm text-muted-foreground">Fees</p><p className="font-semibold">{formatCurrency(a.feesAmount.toFixed(2))}</p></div>
        <div className="rounded-md border p-3"><p className="text-sm text-muted-foreground">Discounts / scholarships</p><p className="font-semibold">-{formatCurrency(a.discountAmount.plus(a.scholarshipAmount).toFixed(2))}</p></div>
        <div className="rounded-md border p-3"><p className="text-sm text-muted-foreground">Balance</p><p className="font-semibold">{formatCurrency(a.balance.toFixed(2))}</p></div>
      </div>
      <p className="text-sm text-muted-foreground">Total assessed {formatCurrency(a.totalAssessed.toFixed(2))} · Paid {formatCurrency(a.amountPaid.toFixed(2))} · {a.totalUnits} units</p>

      <div className="rounded-md border p-3">
        <h2 className="font-semibold">Line items</h2>
        <ul className="mt-1 space-y-1 text-sm">
          {lines.map((l, i) => <li key={i} className="flex justify-between"><span>{l.label ?? l.code}</span><span>{l.amount}</span></li>)}
        </ul>
      </div>

      <InstallmentForm assessmentId={a.id} />
      {a.installments.length > 0 && (
        <div className="overflow-auto rounded-md border">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">#</th><th className="p-2">Due</th><th className="p-2">Due amount</th><th className="p-2">Paid</th><th className="p-2">Status</th></tr></thead>
            <tbody>
              {a.installments.map((inst) => (
                <tr key={inst.id} className="border-b last:border-0">
                  <td className="p-2">{inst.sequence}</td><td className="p-2">{inst.dueDate.toISOString().slice(0, 10)}</td>
                  <td className="p-2">{formatCurrency(inst.amountDue.toFixed(2))}</td><td className="p-2">{formatCurrency(inst.amountPaid.toFixed(2))}</td>
                  <td className="p-2"><Badge variant="outline">{inst.status}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <RecordPaymentForm studentId={a.studentId} assessmentId={a.id} />

      <div className="rounded-md border p-3">
        <h2 className="font-semibold">Payments</h2>
        <div className="mt-1 space-y-1 text-sm">
          {a.payments.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-2 border-b py-1 last:border-0">
              <span>{p.paidAt.toISOString().slice(0, 10)}</span>
              <span className="font-medium">{formatCurrency(p.amount.toFixed(2))}</span>
              <span className="text-muted-foreground">{p.method} · {p.referenceNumber}{p.gatewayProvider ? ` · ${p.gatewayProvider}` : ""}</span>
              {p.voidedAt ? <Badge variant="destructive">VOIDED</Badge> : <span className="ml-auto inline-flex gap-1"><ReceiptButtons paymentId={p.id} /><VoidPaymentButton paymentId={p.id} /></span>}
            </div>
          ))}
          {a.payments.length === 0 && <p className="text-muted-foreground">No payments yet.</p>}
        </div>
      </div>
      <Link className="text-sm underline" href={`/students/${a.studentId}`}>Student record</Link>
    </section>
  );
}

export default function AssessmentDetailPage(props: Parameters<typeof AssessmentDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AssessmentDetailPageContent {...props} />
    </Suspense>
  );
}
