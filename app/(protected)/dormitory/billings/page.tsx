import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { GenerateBillingsForm, RecordDormPaymentButton } from "@/components/campus/forms";

async function DormitoryBillingsPageContent() {
  await requireRole("ADMIN", "DORM_MANAGER", "REGISTRAR");
  const rows = await prisma.dormitoryBilling.findMany({
    orderBy: [{ status: "asc" }, { dueDate: "asc" }],
    take: 200,
    include: { assignment: { include: { student: { select: { studentId: true, lastName: true, firstName: true } } } } },
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Dormitory Billings</h1>
      <GenerateBillingsForm />
      <div className="space-y-2">
        {rows.map((b) => (
          <div key={b.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{b.assignment.student.lastName}, {b.assignment.student.firstName} ({b.assignment.student.studentId})</span>
            <span className="text-muted-foreground">{b.billingMonth.toISOString().slice(0, 7)} · due {b.dueDate.toISOString().slice(0, 10)}</span>
            <Badge variant={b.status === "PAID" ? "default" : b.status === "OVERDUE" ? "destructive" : "secondary"}>{b.status} · ₱{b.amount.toFixed(2)}</Badge>
            {b.consolidatedAt && <Badge variant="outline">consolidated</Badge>}
            {b.status !== "PAID" && <span className="ml-auto"><RecordDormPaymentButton billingId={b.id} /></span>}
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No billings yet — generate for checked-in assignments.</p>}
      </div>
    </section>
  );
}

export default function DormitoryBillingsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <DormitoryBillingsPageContent />
    </Suspense>
  );
}
