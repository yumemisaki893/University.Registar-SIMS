import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { AddCopyForm, ArchiveItemButton, ReserveButton } from "@/components/campus/forms";

async function LibraryItemDetailPageContent({ params }: PageProps<"/library/catalog/[id]">) {
  const user = await requireRole("ADMIN", "LIBRARIAN", "REGISTRAR", "STUDENT", "FACULTY");
  const { id } = await params;
  const item = await prisma.libraryItem.findUnique({
    where: { id },
    include: {
      copies: {
        include: {
          borrowings: { where: { status: { in: ["ACTIVE", "OVERDUE"] } }, include: { student: { select: { studentId: true } }, faculty: { select: { lastName: true } } } },
        },
      },
      reservations: { where: { status: "ACTIVE" }, orderBy: { reservedAt: "asc" } },
    },
  });
  if (!item) return <p className="text-sm text-destructive">Item not found.</p>;
  const isLib = user.role === "ADMIN" || user.role === "LIBRARIAN";
  let myStudentId: string | undefined;
  if (user.role === "STUDENT") {
    const me = await prisma.user.findUnique({ where: { id: user.id }, select: { linkedStudentId: true } }).catch(() => null);
    myStudentId = me?.linkedStudentId ?? undefined;
  }
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{item.title}</h1>
        <Badge variant="outline">{item.category}</Badge>
        {!item.isActive && <Badge variant="destructive">archived</Badge>}
        {isLib && <span className="ml-auto"><ArchiveItemButton itemId={item.id} /></span>}
      </div>
      <p className="text-sm text-muted-foreground">
        {item.author}{item.publisher ? ` · ${item.publisher}` : ""}{item.publicationYear ? ` · ${item.publicationYear}` : ""}{item.isbn ? ` · ISBN ${item.isbn}` : ""}
      </p>
      <p className="text-sm">{item.description ?? ""}</p>
      {myStudentId && <ReserveButton itemId={item.id} studentId={myStudentId} />}
      <div className="space-y-2">
        <h2 className="font-semibold">Copies</h2>
        {item.copies.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span className="font-mono">{c.copyNumber}</span>
            <span className="font-mono text-xs text-muted-foreground">{c.barcodeValue}</span>
            <Badge variant={c.status === "AVAILABLE" ? "default" : "secondary"}>{c.status}</Badge>
            <Badge variant="outline">{c.condition}</Badge>
            {c.location && <span className="text-muted-foreground">{c.location}</span>}
            {c.borrowings[0] && (
              <span className="text-xs text-muted-foreground">
                borrowed by {c.borrowings[0].student ? c.borrowings[0].student.studentId : c.borrowings[0].faculty?.lastName ?? c.borrowings[0].guestName} · due {c.borrowings[0].dueAt.toISOString().slice(0, 10)}
              </span>
            )}
          </div>
        ))}
        {item.copies.length === 0 && <p className="text-sm text-muted-foreground">No copies.</p>}
      </div>
      {item.reservations.length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Active reservations ({item.reservations.length})</p>
          {item.reservations.map((r) => (
            <p key={r.id} className="text-muted-foreground">Reserved {r.reservedAt.toISOString().slice(0, 10)} · expires {r.expiresAt.toISOString().slice(0, 10)}</p>
          ))}
        </div>
      )}
      {isLib && <AddCopyForm itemId={item.id} />}
    </section>
  );
}

export default function LibraryItemDetailPage(props: Parameters<typeof LibraryItemDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <LibraryItemDetailPageContent {...props} />
    </Suspense>
  );
}
