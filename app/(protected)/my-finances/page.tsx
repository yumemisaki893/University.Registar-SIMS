import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/finance/money";
import { PayNowButton, ReceiptButtons } from "@/components/finance/finance-clients";
import { ApplySelfDiscount } from "@/components/finance/apply-self-discount";

async function MyFinancesContent() {
  const actor = await requireUser();
  const me = actor.role === "STUDENT"
    ? await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } })
    : null;
  const studentId = me?.linkedStudentId ?? null;
  if (!studentId) return <p className="text-sm text-muted-foreground">No linked student record.</p>;

  const [assessments, payments, grants, discounts, holds] = await Promise.all([
    prisma.feeAssessment.findMany({ where: { studentId }, orderBy: { createdAt: "desc" }, include: { term: { select: { code: true, label: true } } } }),
    prisma.payment.findMany({ where: { studentId }, orderBy: { paidAt: "desc" }, take: 50 }),
    prisma.scholarshipGrant.findMany({ where: { studentId }, orderBy: { appliedAt: "desc" }, include: { scholarship: { select: { code: true, name: true } } } }),
    prisma.discount.findMany({ where: { isActive: true, requiresApproval: false }, orderBy: { code: "asc" } }),
    prisma.hold.findMany({ where: { studentId, releasedAt: null }, orderBy: { createdAt: "desc" } }),
  ]);
  const gatewayEnabled = Boolean(process.env.PAYMENT_GATEWAY);

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">My Finances</h1>
      {holds.filter((h) => h.severity === "BLOCKING").map((h) => (
        <div key={h.id} role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm">
          <span className="font-medium">Financial hold:</span> {h.type} — {h.reason} (blocks {((h.blocksJson as string[]) ?? []).join(", ")})
        </div>
      ))}

      <div className="space-y-2">
        {assessments.map((a) => (
          <div key={a.id} className="rounded-md border p-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Link className="font-medium underline" href={`/my-finances/${a.id}`}>{a.term.label}</Link>
              <Badge variant={a.status === "FULLY_PAID" ? "default" : a.status === "CANCELLED" ? "destructive" : "secondary"}>{a.status}</Badge>
              <span className="text-muted-foreground">{a.totalUnits}u · tuition {formatCurrency(a.tuitionAmount.toFixed(2))} · fees {formatCurrency(a.feesAmount.toFixed(2))}</span>
              <span className="ml-auto font-medium">Balance {formatCurrency(a.balance.toFixed(2))}</span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Assessed {formatCurrency(a.totalAssessed.toFixed(2))} · Paid {formatCurrency(a.amountPaid.toFixed(2))}
              {a.discountAmount.gt(0) ? ` · Discounts -${formatCurrency(a.discountAmount.toFixed(2))}` : ""}
              {a.scholarshipAmount.gt(0) ? ` · Scholarships -${formatCurrency(a.scholarshipAmount.toFixed(2))}` : ""}
            </p>
            {a.balance.gt(0) && (
              <div className="mt-2 flex gap-2">
                {gatewayEnabled ? (
                  <Link href={`/pay/${a.id}`} className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground">Pay now</Link>
                ) : (
                  <span className="text-xs text-muted-foreground">Online payment is not enabled — pay at the cashier/Finance office.</span>
                )}
                <PayNowButton assessmentId={a.id} amount={Number(a.balance.toFixed(2))} />
              </div>
            )}
          </div>
        ))}
        {assessments.length === 0 && <p className="text-sm text-muted-foreground">No assessments yet for your enrollments.</p>}
      </div>

      <div className="rounded-md border p-3">
        <h2 className="font-semibold">Payment history</h2>
        <ul className="mt-1 space-y-1 text-sm">
          {payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 border-b py-1 last:border-0">
              <span>{p.paidAt.toISOString().slice(0, 10)}</span>
              <span className="font-medium">{formatCurrency(p.amount.toFixed(2))}</span>
              <span className="text-muted-foreground">{p.method} · {p.referenceNumber}</span>
              {p.voidedAt ? <Badge variant="destructive">VOIDED</Badge> : <ReceiptButtons paymentId={p.id} />}
            </li>
          ))}
          {payments.length === 0 && <li className="text-muted-foreground">No payments recorded.</li>}
        </ul>
      </div>

      <div className="rounded-md border p-3">
        <h2 className="font-semibold">Scholarship grants</h2>
        <ul className="mt-1 space-y-1 text-sm">
          {grants.map((g) => (
            <li key={g.id} className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{g.scholarship.code}</span>
              <Badge variant="outline">{g.status}</Badge>
              <span className="text-muted-foreground">AY {g.academicYear}{g.disbursedAmount ? ` · disbursed ${formatCurrency(g.disbursedAmount.toFixed(2))}` : ""}</span>
            </li>
          ))}
          {grants.length === 0 && <li className="text-muted-foreground">No grants.</li>}
        </ul>
      </div>

      {discounts.length > 0 && (
        <div className="rounded-md border p-3">
          <h2 className="font-semibold">Apply for a discount (no pre-approval needed)</h2>
          <ApplySelfDiscount studentId={studentId} discounts={discounts.map((d) => ({ id: d.id, code: d.code, name: d.name, value: d.value.toFixed(2), type: d.type }))} />
        </div>
      )}
    </section>
  );
}

export default function MyFinancesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyFinancesContent />
    </Suspense>
  );
}
