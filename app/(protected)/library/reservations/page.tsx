import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ReservationActions } from "@/components/campus/forms";

async function LibraryReservationsPageContent() {
  await requireRole("ADMIN", "LIBRARIAN");
  const rows = await prisma.libraryReservation.findMany({
    where: { status: "ACTIVE" },
    orderBy: { reservedAt: "asc" },
    take: 100,
    include: {
      item: { include: { copies: { where: { status: "AVAILABLE" }, select: { id: true, copyNumber: true } } } },
      student: { select: { studentId: true, lastName: true } },
    },
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Reservation Queue</h1>
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span className="font-medium">{r.item.title}</span>
            <span className="text-muted-foreground">{r.student ? `${r.student.lastName} (${r.student.studentId})` : r.guestName ?? "faculty"}</span>
            <Badge variant="outline">expires {r.expiresAt.toISOString().slice(0, 10)}</Badge>
            <span className="ml-auto">
              <ReservationActions reservationId={r.id} copies={r.item.copies.map((c) => ({ id: c.id, label: `Copy ${c.copyNumber}` }))} />
            </span>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No active reservations.</p>}
      </div>
    </section>
  );
}

export default function LibraryReservationsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <LibraryReservationsPageContent />
    </Suspense>
  );
}
