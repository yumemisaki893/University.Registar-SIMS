import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/finance/money";

async function FinanceAssessmentsPageContent({ searchParams }: PageProps<"/finance/assessments">) {
  await requireRole("FINANCE", "ADMIN", "REGISTRAR");
  const sp = await searchParams;
  const termId = typeof sp?.termId === "string" ? sp.termId : undefined;
  const status = typeof sp?.status === "string" ? sp.status : undefined;
  const [terms, rows] = await Promise.all([
    prisma.term.findMany({ orderBy: { startDate: "desc" }, select: { id: true, code: true } }),
    prisma.feeAssessment.findMany({
      where: { ...(termId ? { termId } : {}), ...(status ? { status: status as never } : {}) },
      orderBy: { createdAt: "desc" },
      take: 300,
      include: { student: { select: { studentId: true, firstName: true, lastName: true, program: true } }, term: { select: { code: true } } },
    }),
  ]);

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Assessments</h1>
      <form method="get" className="flex flex-wrap items-end gap-2">
        <label className="block space-y-1 text-sm">Term
          <select name="termId" defaultValue={termId ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="">All</option>
            {terms.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}
          </select>
        </label>
        <label className="block space-y-1 text-sm">Status
          <select name="status" defaultValue={status ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="">All</option>
            <option>ASSESSED</option><option>PARTIALLY_PAID</option><option>FULLY_PAID</option><option>OVERDUE</option><option>CANCELLED</option>
          </select>
        </label>
        <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Filter</button>
      </form>
      <div className="space-y-2">
        {rows.map((a) => (
          <Link key={a.id} href={`/finance/assessments/${a.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm hover:bg-accent">
            <span className="font-medium">{a.student.lastName}, {a.student.firstName} ({a.student.studentId})</span>
            <span className="text-muted-foreground">{a.term.code} · {a.totalUnits}u · {a.student.program}</span>
            <Badge variant={a.status === "FULLY_PAID" ? "default" : a.status === "CANCELLED" ? "destructive" : "secondary"}>{a.status}</Badge>
            <span className="ml-auto">Balance {formatCurrency(a.balance.toFixed(2))}</span>
          </Link>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No assessments. Assess a student from their finance record or via cohort assessment.</p>}
      </div>
    </section>
  );
}

export default function FinanceAssessmentsPage(props: Parameters<typeof FinanceAssessmentsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <FinanceAssessmentsPageContent {...props} />
    </Suspense>
  );
}
