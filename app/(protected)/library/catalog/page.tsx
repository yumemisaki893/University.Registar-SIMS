import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { CreateLibraryItemForm } from "@/components/campus/forms";

async function LibraryCatalogPageContent({ searchParams }: PageProps<"/library/catalog">) {
  const user = await requireRole("ADMIN", "LIBRARIAN", "REGISTRAR", "STUDENT", "FACULTY");
  const sp = await searchParams;
  const q = typeof sp?.q === "string" ? sp.q : undefined;
  const category = typeof sp?.category === "string" ? sp.category : undefined;
  const items = await prisma.libraryItem.findMany({
    where: {
      isActive: true,
      ...(category ? { category: category as never } : {}),
      ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" as const } }, { author: { contains: q, mode: "insensitive" as const } }, { isbn: q }] } : {}),
    },
    orderBy: { title: "asc" },
    take: 100,
    include: { copies: { select: { status: true, copyNumber: true, barcodeValue: true } } },
  }).catch(() => []);
  const isLib = user.role === "ADMIN" || user.role === "LIBRARIAN";
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Library Catalog</h1>
      {isLib && <CreateLibraryItemForm />}
      <form method="get" className="flex flex-wrap items-end gap-2">
        <label className="block space-y-1 text-sm">Search<input name="q" defaultValue={q ?? ""} placeholder="Title, author, ISBN…" className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" /></label>
        <label className="block space-y-1 text-sm">Category
          <select name="category" defaultValue={category ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="">All</option>
            {["GENERAL_REFERENCE", "FILIPINIANA", "RESERVE_TEXTBOOK", "PERIODICAL", "THESIS_DISSERTATION", "MULTIMEDIA", "E_RESOURCE", "CHILDREN_YOUNG_ADULT", "SPECIAL_COLLECTION"].map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Search</button>
      </form>
      <div className="space-y-2">
        {items.map((item) => {
          const available = item.copies.filter((c) => c.status === "AVAILABLE").length;
          return (
            <div key={item.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
              <Link className="font-medium underline" href={`/library/catalog/${item.id}`}>{item.title}</Link>
              <span className="text-muted-foreground">{item.author}{item.publicationYear ? ` (${item.publicationYear})` : ""}</span>
              <Badge variant="outline">{item.category}</Badge>
              <Badge variant={available ? "default" : "secondary"}>{available} available / {item.copies.length} copies</Badge>
              {item.isbn && <span className="font-mono text-xs text-muted-foreground">{item.isbn}</span>}
            </div>
          );
        })}
        {items.length === 0 && <p className="text-sm text-muted-foreground">No items match.</p>}
      </div>
    </section>
  );
}

export default function LibraryCatalogPage(props: Parameters<typeof LibraryCatalogPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <LibraryCatalogPageContent {...props} />
    </Suspense>
  );
}
