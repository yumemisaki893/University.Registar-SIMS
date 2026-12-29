import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { AssessFineForm, FineActions } from "@/components/campus/forms";

async function LibraryFinesPageContent() {
  await requireRole("ADMIN", "LIBRARIAN");
  const [fines, borrowings] = await Promise.all([
    prisma.libraryFine.findMany({
      orderBy: { assessedAt: "desc" }, take: 100,
      include: { borrowing: { include: { student: { select: { studentId: true, lastName: true } }, copy: { include: { item: { select: { title: true } } } } } } },
    }).catch(() => []),
    prisma.libraryBorrowing.findMany({
      orderBy: { borrowedAt: "desc" }, take: 100,
      include: { student: { select: { studentId: true } }, copy: { include: { item: { select: { title: true } } } } },
    }).catch(() => []),
  ]);
  const unpaidTotal = fines.filter((f) => f.status === "UNPAID").reduce((s, f) => s + Number(f.amount.toFixed(2)), 0);
  return (
    <section className="space-y-4">
      <div className="flex items-center gap-2">
        <h1 className="text-xl font-semibold">Library Fines</h1>
        <Badge variant="outline">Unpaid ₱{unpaidTotal.toFixed(2)}</Badge>
      </div>
      <AssessFineForm borrowings={borrowings.map((b) => ({ id: b.id, label: `${b.copy.item.title} — ${b.student?.studentId ?? b.guestName ?? "faculty"}` }))} />
      <div className="space-y-2">
        {fines.map((f) => (
          <div key={f.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span className="font-medium">{f.borrowing.copy.item.title}</span>
            <span className="text-muted-foreground">{f.borrowing.student ? `${f.borrowing.student.lastName} (${f.borrowing.student.studentId})` : ""}</span>
            <Badge variant="outline">{f.type}</Badge>
            <Badge variant={f.status === "PAID" ? "default" : f.status === "WAIVED" ? "secondary" : "destructive"}>{f.status} · ₱{f.amount.toFixed(2)}</Badge>
            {f.status === "UNPAID" && <span className="ml-auto"><FineActions fineId={f.id} /></span>}
            {f.waiverReason && <span className="w-full text-xs text-muted-foreground">Waived: {f.waiverReason}</span>}
          </div>
        ))}
        {fines.length === 0 && <p className="text-sm text-muted-foreground">No fines.</p>}
      </div>
    </section>
  );
}

export default function LibraryFinesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <LibraryFinesPageContent />
    </Suspense>
  );
}
