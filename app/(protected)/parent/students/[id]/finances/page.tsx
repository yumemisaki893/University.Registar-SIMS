import { Suspense } from "react";
import Link from "next/link";
import { assertParentConsent, logParentView } from "@/lib/parent/actions";
import { prisma } from "@/lib/prisma";
import { ForbiddenBoundary } from "@/components/layout/forbidden";
import { formatCurrency } from "@/lib/finance/money";
import { Badge } from "@/components/ui/badge";

async function ParentFinancesPageContent({ params }: PageProps<"/parent/students/[id]/finances">) {
  const { id } = await params;
  const student = await prisma.student.findFirst({ where: { OR: [{ id }, { studentId: id }] }, select: { id: true, firstName: true, lastName: true } });
  if (!student) return <p className="text-sm text-destructive">Student not found.</p>;
  try {
    await assertParentConsent(student.id, "finances");
  } catch {
    return <ForbiddenBoundary forbidden error={new Error("Consent does not include finances (or was revoked).")} />;
  }
  await logParentView(student.id, "finances");
  const [assessments, payments] = await Promise.all([
    prisma.feeAssessment.findMany({ where: { studentId: student.id }, orderBy: { createdAt: "desc" }, include: { term: { select: { code: true } } } }),
    prisma.payment.findMany({ where: { studentId: student.id, voidedAt: null }, orderBy: { paidAt: "desc" }, take: 50 }),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Finances — {student.lastName}, {student.firstName}</h1>
      <div className="space-y-2">
        {assessments.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{a.term.code}</span>
            <Badge variant="outline">{a.status}</Badge>
            <span className="text-muted-foreground">Assessed {formatCurrency(a.totalAssessed.toFixed(2))} · Paid {formatCurrency(a.amountPaid.toFixed(2))}</span>
            <span className="ml-auto font-medium">Balance {formatCurrency(a.balance.toFixed(2))}</span>
            {a.balance.gt(0) && <Link className="underline" href="/my-finances">Pay now (student portal)</Link>}
          </div>
        ))}
        {assessments.length === 0 && <p className="text-sm text-muted-foreground">No assessments.</p>}
      </div>
      <div className="rounded-md border p-3 text-sm">
        <h2 className="font-semibold">Recent payments</h2>
        <ul className="mt-1 space-y-1">
          {payments.map((p) => <li key={p.id}>{p.paidAt.toISOString().slice(0, 10)} · {formatCurrency(p.amount.toFixed(2))} · {p.method} · {p.referenceNumber}</li>)}
          {payments.length === 0 && <li className="text-muted-foreground">None.</li>}
        </ul>
      </div>
    </section>
  );
}

export default function ParentFinancesPage(props: Parameters<typeof ParentFinancesPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ParentFinancesPageContent {...props} />
    </Suspense>
  );
}
