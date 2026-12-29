import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

async function DocumentRequestsPageContent() {
  await requireRole("ADMIN", "REGISTRAR");
  const rows = await prisma.documentRequest.findMany({
    orderBy: { requestedAt: "desc" },
    take: 200,
    include: { student: { select: { studentId: true, firstName: true, lastName: true } } },
  });
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Document Requests</h1>
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{r.student.lastName}, {r.student.firstName} ({r.student.studentId})</span>
            <Badge variant="outline">{r.kind.replace(/_/g, " ")}</Badge>
            <Badge variant={r.status === "COMPLETED" ? "default" : "secondary"}>{r.status}</Badge>
            <span className="text-muted-foreground">{r.requestedAt.toISOString().slice(0, 10)}{r.purpose ? ` · ${r.purpose}` : ""}</span>
            {r.status === "PENDING" && (
              <Button asChild size="sm" className="ml-auto">
                <Link href="/admin/documents/issue">Fulfill by issuing</Link>
              </Button>
            )}
            {r.documentId && <span className="text-muted-foreground">document: {r.documentId.slice(0, 8)}…</span>}
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No document requests.</p>}
      </div>
    </section>
  );
}

export default function DocumentRequestsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <DocumentRequestsPageContent />
    </Suspense>
  );
}
