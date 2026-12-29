import { Suspense } from "react";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function MyDormitoryPageContent() {
  const actor = await requireUser();
  const me = actor.role === "STUDENT"
    ? await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } })
    : null;
  const studentId = me?.linkedStudentId ?? null;
  if (!studentId) return <p className="text-sm text-muted-foreground">No linked student record.</p>;
  const [assignments, incidents] = await Promise.all([
    prisma.dormitoryAssignment.findMany({
      where: { studentId },
      orderBy: { assignedAt: "desc" },
      include: {
        room: { include: { dormitory: { select: { name: true, code: true } } } },
        billings: { orderBy: { billingMonth: "desc" }, take: 12 },
      },
    }).catch(() => []),
    prisma.dormitoryIncident.findMany({ where: { studentId }, orderBy: { occurredAt: "desc" }, take: 20 }).catch(() => []),
  ]);
  const current = assignments.find((a) => a.status === "CHECKED_IN" || a.status === "RESERVED");
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">My Dormitory</h1>
      {current ? (
        <div className="rounded-md border p-4 text-sm">
          <p className="font-medium">{current.room.dormitory.name} — Room {current.room.roomNumber}{current.bedNumber ? ` · Bed ${current.bedNumber}` : ""}</p>
          <p className="text-muted-foreground">{current.academicYear} {current.semester} · ₱{current.monthlyRate.toFixed(2)}/month · deposit {current.securityDepositPaid ? "paid" : "outstanding"}</p>
          <p className="mt-1"><Badge>{current.status}</Badge>{current.checkInAt ? <span className="ml-2 text-muted-foreground">checked in {current.checkInAt.toISOString().slice(0, 10)}</span> : null}</p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No active dormitory assignment. Visit the dormitory office to apply.</p>
      )}
      {current && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Billing history</p>
          {current.billings.map((b) => (
            <div key={b.id} className="flex items-center gap-2 border-b py-1 last:border-0">
              <span>{b.billingMonth.toISOString().slice(0, 7)}</span>
              <Badge variant={b.status === "PAID" ? "default" : "secondary"}>{b.status} · ₱{b.amount.toFixed(2)}</Badge>
              <span className="text-muted-foreground">due {b.dueDate.toISOString().slice(0, 10)}{b.paymentReference ? ` · ref ${b.paymentReference}` : ""}</span>
            </div>
          ))}
          {current.billings.length === 0 && <p className="text-muted-foreground">No billings yet.</p>}
        </div>
      )}
      {incidents.length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Incident reports involving you</p>
          {incidents.map((i) => (
            <p key={i.id} className="border-b py-1 last:border-0">{i.occurredAt.toISOString().slice(0, 10)} · {i.category} ({i.severity}) — {i.resolutionStatus}: {i.description}</p>
          ))}
        </div>
      )}
    </section>
  );
}

export default function MyDormitoryPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyDormitoryPageContent />
    </Suspense>
  );
}
