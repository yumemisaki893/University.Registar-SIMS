import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

async function BatchesPageContent() {
  const user = await requireRole("ADMIN", "REGISTRAR");
  const batches = await prisma.idBatch.findMany({
    orderBy: { createdAt: "desc" },
    include: { template: { select: { name: true } } },
  });
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">ID Batches</h1>
        {user.role === "ADMIN" && <Button asChild><Link href="/admin/ids/batches/new">New batch</Link></Button>}
      </div>
      <div className="space-y-2">
        {batches.map((b) => {
          const done = b.completedCount + b.failedCount;
          const pct = b.totalCount > 0 ? Math.round((done / b.totalCount) * 100) : 0;
          return (
            <div key={b.id} className="rounded-md border p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Link className="font-medium underline" href={`/admin/ids/batches/${b.id}`}>{b.template.name}</Link>
                <Badge variant="outline">{b.status}</Badge>
                <span className="text-muted-foreground">{b.completedCount}/{b.totalCount} completed · {b.failedCount} failed · {b.createdAt.toISOString().slice(0, 10)}</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
        {batches.length === 0 && <p className="text-sm text-muted-foreground">No batches yet.</p>}
      </div>
    </section>
  );
}

export default function BatchesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <BatchesPageContent />
    </Suspense>
  );
}
