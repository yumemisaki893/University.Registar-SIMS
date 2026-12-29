import { Suspense } from "react";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { formatCurrency } from "@/lib/finance/money";
import { PayNowButton } from "@/components/finance/finance-clients";

async function PayPageContent({ params, searchParams }: PageProps<"/pay/[assessmentId]">) {
  const actor = await requireUser();
  const { assessmentId } = await params;
  const sp = await searchParams;
  const a = await prisma.feeAssessment.findUnique({
    where: { id: assessmentId },
    include: { student: true, term: true },
  });
  if (!a) return <p className="text-sm text-destructive">Assessment not found.</p>;
  if (actor.role === "STUDENT") {
    const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
    if (!me?.linkedStudentId || me.linkedStudentId !== a.studentId) {
      return <p className="text-sm text-destructive">Forbidden.</p>;
    }
  }
  const gateway = process.env.PAYMENT_GATEWAY;
  const intentCreated = sp?.intent === "created";

  return (
    <section className="mx-auto max-w-md space-y-4 py-6">
      <h1 className="text-xl font-semibold">Pay Assessment</h1>
      <div className="rounded-md border p-4 text-sm">
        <dl className="space-y-1">
          <div className="flex justify-between"><dt className="text-muted-foreground">Student</dt><dd>{a.student.lastName}, {a.student.firstName}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Term</dt><dd>{a.term.code}</dd></div>
          <div className="flex justify-between font-medium"><dt>Balance</dt><dd>{formatCurrency(a.balance.toFixed(2))}</dd></div>
        </dl>
      </div>
      {!gateway ? (
        <p className="text-sm text-muted-foreground">
          Online payment is not enabled (PAYMENT_GATEWAY unset). Please pay at the Finance office / cashier.
        </p>
      ) : a.balance.gt(0) ? (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">Pay via {gateway} (card/GCash/Maya depending on provider config). You will be redirected to the secure checkout.</p>
          <PayNowButton assessmentId={a.id} amount={Number(a.balance.toFixed(2))} />
          {intentCreated && <p className="text-sm">Payment intent created — check your email/app for the checkout link, or retry.</p>}
        </div>
      ) : (
        <p className="text-sm">This assessment is fully paid. Receipts are available in My Finances.</p>
      )}
    </section>
  );
}

export default function PayPage(props: Parameters<typeof PayPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <PayPageContent {...props} />
    </Suspense>
  );
}
