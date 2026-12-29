import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { RenewButtonPlaceholder } from "@/components/campus/my-actions";

async function MyLibraryPageContent() {
  const actor = await requireUser();
  let studentId: string | null = null;
  let facultyId: string | null = null;
  if (actor.role === "STUDENT") {
    const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
    studentId = me?.linkedStudentId ?? null;
  } else if (actor.role === "FACULTY") {
    const f = await prisma.faculty.findFirst({ where: { userId: actor.id }, select: { id: true } }).catch(() => null);
    facultyId = f?.id ?? null;
  }
  if (!studentId && !facultyId) return <p className="text-sm text-muted-foreground">No linked student or faculty record.</p>;
  const where = studentId ? { studentId } : { facultyId: facultyId! };
  const [borrowings, fines, reservations] = await Promise.all([
    prisma.libraryBorrowing.findMany({ where, orderBy: { dueAt: "asc" }, take: 50, include: { copy: { include: { item: { select: { title: true } } } } } }).catch(() => []),
    prisma.libraryFine.findMany({ where: { borrowing: where, status: "UNPAID" }, include: { borrowing: { include: { copy: { include: { item: { select: { title: true } } } } } } } }).catch(() => []),
    prisma.libraryReservation.findMany({ where: { ...(studentId ? { studentId } : { facultyId: facultyId! }) }, orderBy: { reservedAt: "desc" }, take: 20, include: { item: { select: { title: true } } } }).catch(() => []),
  ]);
  const unpaidTotal = fines.reduce((s, f) => s + Number(f.amount.toFixed(2)), 0);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">My Library</h1>
      {fines.length > 0 && (
        <div className="rounded-md border border-destructive/40 p-3 text-sm">
          <p className="font-medium">Unpaid fines: ₱{unpaidTotal.toFixed(2)} — settle at the circulation desk or cashier (reference your student ID).</p>
          {fines.map((f) => <p key={f.id} className="text-muted-foreground">{f.borrowing.copy.item.title} · {f.type} · ₱{f.amount.toFixed(2)}</p>)}
        </div>
      )}
      <div className="space-y-2">
        <h2 className="font-semibold">Current borrowings</h2>
        {borrowings.map((b) => (
          <div key={b.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{b.copy.item.title}</span>
            <Badge variant={b.status === "OVERDUE" ? "destructive" : b.status === "ACTIVE" ? "default" : "secondary"}>{b.status}</Badge>
            <span className="text-muted-foreground">due {b.dueAt.toISOString().slice(0, 10)} · renewed {b.renewedCount}×</span>
            {(b.status === "ACTIVE" || b.status === "OVERDUE") && <span className="ml-auto"><RenewButtonPlaceholder borrowingId={b.id} /></span>}
          </div>
        ))}
        {borrowings.length === 0 && <p className="text-sm text-muted-foreground">No borrowings.</p>}
      </div>
      {reservations.length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Reservations</p>
          {reservations.map((r) => <p key={r.id}>{r.item.title} — {r.status} (expires {r.expiresAt.toISOString().slice(0, 10)})</p>)}
        </div>
      )}
      <p className="text-sm"><Link className="underline" href="/library/catalog">Browse catalog</Link></p>
    </section>
  );
}

export default function MyLibraryPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyLibraryPageContent />
    </Suspense>
  );
}
