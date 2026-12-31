import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/finance/money";
import { ReceiptButtons } from "@/components/finance/finance-clients";

async function MyAssessmentPageContent({ params }: PageProps<"/my-finances/[assessmentId]">) {
  const actor = await requireUser();
  const { assessmentId } = await params;
  const a = await prisma.feeAssessment.findUnique({
    where: { id: assessmentId },
    include: { student: true, term: true, payments: { orderBy: { paidAt: "asc" } }, installments: { orderBy: { sequence: "asc" } } },
  });
  if (!a) return <p className="text-sm text-destructive">Assessment not found.</p>;
  if (actor.role === "STUDENT") {
    const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
    if (!me?.linkedStudentId || me.linkedStudentId !== a.studentId) {
      return <p className="text-sm text-destructive">Forbidden.</p>;
    }
  }
  const lines = (a.lineItemsJson as { label?: string; code?: string; amount?: string }[] | null) ?? [];

  return (
    <section className="space-y-4 print:p-0">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <h1 className="text-xl font-semibold">Statement of Account — {a.term.code}</h1>
        <Badge>{a.status}</Badge>
        <span className="ml-auto"><ReceiptButtons assessmentId={a.id} /></span>
      </div>
      <div className="rounded-md border p-4">
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between"><dt className="text-muted-foreground">Student</dt><dd>{a.student.lastName}, {a.student.firstName} ({a.student.studentId})</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Term</dt><dd>{a.term.label}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Units</dt><dd>{a.totalUnits}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Tuition</dt><dd>{formatCurrency(a.tuitionAmount.toFixed(2))}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Fees</dt><dd>{formatCurrency(a.feesAmount.toFixed(2))}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Discounts</dt><dd>-{formatCurrency(a.discountAmount.toFixed(2))}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Scholarships</dt><dd>-{formatCurrency(a.scholarshipAmount.toFixed(2))}</dd></div>
          <div className="flex justify-between font-medium"><dt>Total assessed</dt><dd>{formatCurrency(a.totalAssessed.toFixed(2))}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Paid</dt><dd>{formatCurrency(a.amountPaid.toFixed(2))}</dd></div>
          <div className="flex justify-between font-medium"><dt>Balance</dt><dd>{formatCurrency(a.balance.toFixed(2))}</dd></div>
        </dl>
      </div>
      <div className="rounded-md border p-3 text-sm">
        <h2 className="font-semibold">Line items</h2>
        <ul className="mt-1 space-y-1">
          {lines.map((l, i) => <li key={i} className="flex justify-between"><span>{l.label ?? l.code}</span><span>{l.amount}</span></li>)}
        </ul>
      </div>
      {a.installments.length > 0 && (
        <div className="overflow-auto rounded-md border">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">#</th><th className="p-2">Due</th><th className="p-2">Amount</th><th className="p-2">Paid</th><th className="p-2">Status</th></tr></thead>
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
      <div className="rounded-md border p-3 text-sm">
        <h2 className="font-semibold">Payments</h2>
        <ul className="mt-1 space-y-1">
          {a.payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2">
              <span>{p.paidAt.toISOString().slice(0, 10)}</span><span className="font-medium">{formatCurrency(p.amount.toFixed(2))}</span>
              <span className="text-muted-foreground">{p.method} · {p.referenceNumber}</span>
              {p.voidedAt && <Badge variant="destructive">VOIDED</Badge>}
              {!p.voidedAt && <ReceiptButtons paymentId={p.id} />}
            </li>
          ))}
          {a.payments.length === 0 && <li className="text-muted-foreground">No payments yet.</li>}
        </ul>
      </div>
      <Link className="inline-flex min-h-11 items-center gap-1 text-sm underline print:hidden" href="/my-finances"><ArrowLeft className="size-4" aria-hidden /> All finances</Link>
    </section>
  );
}

export default function MyAssessmentPage(props: Parameters<typeof MyAssessmentPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyAssessmentPageContent {...props} />
    </Suspense>
  );
}
