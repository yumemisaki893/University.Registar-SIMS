import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ApplyDiscountForm } from "@/components/finance/finance-clients";

async function DiscountsPageContent() {
  await requireRole("FINANCE", "ADMIN", "REGISTRAR");
  const [discounts, pending, students, terms] = await Promise.all([
    prisma.discount.findMany({ orderBy: { code: "asc" } }),
    prisma.studentDiscount.findMany({ where: { status: "PENDING" }, include: { discount: true, student: { select: { studentId: true, lastName: true, firstName: true } } }, take: 100 }),
    prisma.student.findMany({ where: { softDeleted: false }, orderBy: { lastName: "asc" }, take: 200, select: { id: true, studentId: true, firstName: true, lastName: true } }),
    prisma.term.findMany({ orderBy: { startDate: "desc" }, select: { id: true, code: true } }),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Discounts</h1>
      <ApplyDiscountForm
        students={students.map((s) => ({ id: s.id, label: `${s.lastName}, ${s.firstName} (${s.studentId})` }))}
        discounts={discounts.filter((d) => d.isActive).map((d) => ({ id: d.id, code: d.code, name: d.name }))}
        terms={terms}
      />
      <div className="space-y-2">
        {discounts.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{d.code}</span>
            <span>{d.name}</span>
            <Badge variant="outline">{d.type} {d.value.toFixed(2)}{d.type === "PERCENTAGE" ? "%" : ""} · {d.appliesTo.replace(/_/g, " ")}</Badge>
            {d.requiresApproval && <Badge variant="secondary">requires approval</Badge>}
            {!d.isActive && <Badge variant="destructive">inactive</Badge>}
            {d.program && <span className="text-muted-foreground">{d.program}{d.yearLevel ? ` Y${d.yearLevel}` : ""}</span>}
          </div>
        ))}
      </div>
      <div>
        <h2 className="font-semibold">Pending approvals ({pending.length})</h2>
        <ul className="mt-1 space-y-1 text-sm text-muted-foreground">
          {pending.map((p) => <li key={p.id}>{p.student.lastName}, {p.student.firstName} — {p.discount.code} (approve via student finance record)</li>)}
        </ul>
      </div>
    </section>
  );
}

export default function DiscountsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <DiscountsPageContent />
    </Suspense>
  );
}
