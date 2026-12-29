import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function LibraryDashboardPageContent() {
  await requireRole("ADMIN", "LIBRARIAN", "REGISTRAR");
  // eslint-disable-next-line react-hooks/purity -- server component snapshot of today
  const today = new Date();
  const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const [checkoutsToday, dueSoon, overdue, unpaidFines, topCategories] = await Promise.all([
    prisma.libraryBorrowing.count({ where: { borrowedAt: { gte: startOfDay } } }).catch(() => 0),
    prisma.libraryBorrowing.count({ where: { status: "ACTIVE", dueAt: { lte: new Date(today.getTime() + 3 * 86400000), gt: today } } }).catch(() => 0),
    prisma.libraryBorrowing.count({ where: { status: "OVERDUE" } }).catch(() => 0),
    prisma.libraryFine.aggregate({ where: { status: "UNPAID" }, _sum: { amount: true }, _count: { _all: true } }).catch(() => null),
    prisma.libraryBorrowing.groupBy({ by: ["copyId"], _count: { _all: true } }).then(async (rows) => {
      const copies = await prisma.libraryCopy.findMany({
        where: { id: { in: rows.slice(0, 20).map((r) => r.copyId) } },
        include: { item: { select: { category: true } } },
        take: 20,
      }).catch(() => []);
      const byCat = new Map<string, number>();
      for (const c of copies) byCat.set(c.item.category, (byCat.get(c.item.category) ?? 0) + 1);
      return [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    }).catch(() => [] as [string, number][]),
  ]);
  const cards: [string, string, string][] = [
    ["Checkouts today", String(checkoutsToday), "/library/circulation"],
    ["Due within 3 days", String(dueSoon), "/library/circulation"],
    ["Overdue borrowings", String(overdue), "/library/circulation"],
    ["Unpaid fines", unpaidFines ? `₱${Number(unpaidFines._sum.amount ?? 0).toFixed(2)} (${unpaidFines._count._all})` : "₱0.00 (0)", "/library/fines"],
  ];
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Library</h1>
      <div className="grid gap-3 sm:grid-cols-4">
        {cards.map(([label, value, href]) => (
          <Link key={label} href={href} className="rounded-md border p-3 hover:bg-accent">
            <p className="text-2xl font-semibold">{value}</p>
            <p className="text-sm text-muted-foreground">{label}</p>
          </Link>
        ))}
      </div>
      <div className="rounded-md border p-3 text-sm">
        <h2 className="mb-1 font-semibold">Top borrowed categories</h2>
        {topCategories.map(([cat, n]) => (
          <p key={cat} className="flex justify-between border-b py-1 last:border-0"><span>{cat}</span><Badge variant="outline">{n}</Badge></p>
        ))}
        {topCategories.length === 0 && <p className="text-muted-foreground">No borrowings yet.</p>}
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        {[["/library/catalog", "Catalog"], ["/library/circulation", "Circulation"], ["/library/fines", "Fines"], ["/library/reservations", "Reservations"]].map(([href, label]) => (
          <Link key={href} href={href} className="rounded-md border px-3 py-1.5 hover:bg-accent">{label}</Link>
        ))}
      </div>
    </section>
  );
}

export default function LibraryDashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <LibraryDashboardPageContent />
    </Suspense>
  );
}
