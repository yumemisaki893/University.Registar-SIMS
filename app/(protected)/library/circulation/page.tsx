import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { BorrowingActions, CheckinForm, CheckoutForm } from "@/components/campus/forms";

async function LibraryCirculationPageContent() {
  await requireRole("ADMIN", "LIBRARIAN");
  const [patronTypes, students, faculty, active, overdue] = await Promise.all([
    prisma.libraryPatronType.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }).catch(() => []),
    prisma.student.findMany({ where: { softDeleted: false, status: "ACTIVE" }, orderBy: { lastName: "asc" }, take: 200, select: { id: true, studentId: true, firstName: true, lastName: true } }).catch(() => []),
    prisma.faculty.findMany({ where: { isActive: true }, orderBy: { lastName: "asc" }, take: 100, select: { id: true, firstName: true, lastName: true } }).catch(() => []),
    prisma.libraryBorrowing.findMany({
      where: { status: "ACTIVE" }, orderBy: { dueAt: "asc" }, take: 50,
      include: { copy: { include: { item: { select: { title: true } } } }, student: { select: { studentId: true, lastName: true } }, faculty: { select: { lastName: true } } },
    }).catch(() => []),
    prisma.libraryBorrowing.findMany({
      where: { status: "OVERDUE" }, orderBy: { dueAt: "asc" }, take: 50,
      include: { copy: { include: { item: { select: { title: true } } } }, student: { select: { studentId: true, lastName: true } } },
    }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Circulation Desk</h1>
      <CheckinForm />
      <CheckoutForm
        patronTypes={patronTypes.map((p) => ({ id: p.id, code: p.code }))}
        students={students.map((s) => ({ id: s.id, label: `${s.lastName}, ${s.firstName} (${s.studentId})` }))}
        faculty={faculty.map((f) => ({ id: f.id, label: `${f.lastName}, ${f.firstName}` }))}
      />
      <div className="space-y-2">
        <h2 className="font-semibold">Overdue ({overdue.length})</h2>
        {overdue.map((b) => (
          <div key={b.id} className="flex flex-wrap items-center gap-2 rounded-md border border-destructive/40 p-2 text-sm">
            <span className="font-medium">{b.copy.item.title}</span>
            <span className="text-muted-foreground">{b.student ? `${b.student.lastName} (${b.student.studentId})` : b.guestName}</span>
            <Badge variant="destructive">due {b.dueAt.toISOString().slice(0, 10)}</Badge>
            <span className="ml-auto"><BorrowingActions borrowingId={b.id} copyId={b.copyId} /></span>
          </div>
        ))}
        <h2 className="font-semibold">Active borrowings ({active.length})</h2>
        {active.map((b) => (
          <div key={b.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span className="font-medium">{b.copy.item.title}</span>
            <span className="text-muted-foreground">{b.student ? `${b.student.lastName} (${b.student.studentId})` : b.faculty ? b.faculty.lastName : b.guestName}</span>
            <Badge variant="outline">due {b.dueAt.toISOString().slice(0, 10)}</Badge>
            <span className="ml-auto"><BorrowingActions borrowingId={b.id} copyId={b.copyId} /></span>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function LibraryCirculationPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <LibraryCirculationPageContent />
    </Suspense>
  );
}
