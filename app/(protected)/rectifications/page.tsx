import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

/**
 * Rectification review queue (Admin/Registrar). requireRole throws ForbiddenError
 * for Students, rendered as the 403 UI by the (protected) error boundary.
 * Approve/reject actions arrive with the privacy workflow phase.
 */
async function RectificationsPageContent() {
  await requireRole("ADMIN", "REGISTRAR");
  const rows = await prisma.rectificationRequest.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { student: { select: { studentId: true, firstName: true, lastName: true } } },
  });

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Rectification Requests</h1>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No rectification requests yet.</p>
      ) : (
        <div className="space-y-2">
          {rows.map((r) => (
            <div key={r.id} className="rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">
                  {r.student.lastName}, {r.student.firstName} ({r.student.studentId})
                </span>
                <Badge variant={r.status === "PENDING" ? "default" : "secondary"}>{r.status}</Badge>
                <span className="text-muted-foreground">{r.createdAt.toISOString().slice(0, 10)}</span>
              </div>
              <pre className="mt-2 overflow-auto rounded bg-muted p-2 text-xs">{JSON.stringify(r.changesJson, null, 2)}</pre>
              <p className="mt-1 text-xs text-muted-foreground">Approval workflow arrives in a later phase.</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function RectificationsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <RectificationsPageContent />
    </Suspense>
  );
}
