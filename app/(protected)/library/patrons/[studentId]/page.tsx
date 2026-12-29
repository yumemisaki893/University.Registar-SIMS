import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { getStudentLibraryStatus } from "@/lib/library/actions";
import { BorrowingActions, FineActions } from "@/components/campus/forms";

async function LibraryPatronPageContent({ params }: PageProps<"/library/patrons/[studentId]">) {
  await requireRole("ADMIN", "LIBRARIAN", "REGISTRAR");
  const { studentId } = await params;
  const student = await prisma.student.findFirst({
    where: { OR: [{ id: studentId }, { studentId }] },
    select: { id: true, studentId: true, firstName: true, lastName: true },
  });
  if (!student) return <p className="text-sm text-destructive">Student not found.</p>;
  const [status, borrowings, fines, reservations] = await Promise.all([
    getStudentLibraryStatus(student.id),
    prisma.libraryBorrowing.findMany({
      where: { studentId: student.id },
      orderBy: { borrowedAt: "desc" }, take: 50,
      include: { copy: { include: { item: { select: { title: true } } } } },
    }).catch(() => []),
    prisma.libraryFine.findMany({
      where: { borrowing: { studentId: student.id } },
      orderBy: { assessedAt: "desc" }, take: 50,
      include: { borrowing: { include: { copy: { include: { item: { select: { title: true } } } } } } },
    }).catch(() => []),
    prisma.libraryReservation.findMany({ where: { studentId: student.id }, orderBy: { reservedAt: "desc" }, take: 20, include: { item: { select: { title: true } } } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{student.lastName}, {student.firstName}</h1>
        <span className="font-mono text-sm">{student.studentId}</span>
        <Badge variant={status.isBlocked ? "destructive" : "default"}>{status.isBlocked ? "BLOCKED" : "in good standing"}</Badge>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ["Active borrowings", String(status.activeBorrowings)],
          ["Overdue", String(status.overdueCount)],
          ["Unpaid fines", `₱${status.unpaidFinesTotal.toFixed(2)}`],
          ["Active reservations", String(status.activeReservations)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-md border p-3">
            <p className="text-2xl font-semibold">{value}</p>
            <p className="text-sm text-muted-foreground">{label}</p>
          </div>
        ))}
      </div>
      <div className="space-y-2">
        <h2 className="font-semibold">Borrowings</h2>
        {borrowings.map((b) => (
          <div key={b.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span className="font-medium">{b.copy.item.title}</span>
            <Badge variant={b.status === "OVERDUE" ? "destructive" : b.status === "ACTIVE" ? "default" : "secondary"}>{b.status}</Badge>
            <span className="text-muted-foreground">due {b.dueAt.toISOString().slice(0, 10)} · renewals {b.renewedCount}</span>
            {(b.status === "ACTIVE" || b.status === "OVERDUE" || b.status === "LOST") && <span className="ml-auto"><BorrowingActions borrowingId={b.id} copyId={b.copyId} /></span>}
          </div>
        ))}
      </div>
      <div className="space-y-2">
        <h2 className="font-semibold">Fines</h2>
        {fines.map((f) => (
          <div key={f.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span>{f.borrowing.copy.item.title}</span>
            <Badge variant="outline">{f.type} · ₱{f.amount.toFixed(2)}</Badge>
            <Badge variant={f.status === "PAID" ? "default" : f.status === "WAIVED" ? "secondary" : "destructive"}>{f.status}</Badge>
            {f.status === "UNPAID" && <span className="ml-auto"><FineActions fineId={f.id} /></span>}
          </div>
        ))}
        {fines.length === 0 && <p className="text-sm text-muted-foreground">No fines.</p>}
      </div>
      {reservations.length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Reservations</p>
          {reservations.map((r) => <p key={r.id} className="text-muted-foreground">{r.item.title} — {r.status}, expires {r.expiresAt.toISOString().slice(0, 10)}</p>)}
        </div>
      )}
    </section>
  );
}

export default function LibraryPatronPage(props: Parameters<typeof LibraryPatronPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <LibraryPatronPageContent {...props} />
    </Suspense>
  );
}
