import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { RectificationActions } from "@/components/admin/rectification-actions";
import { getCurrentUser } from "@/lib/auth/session";

async function AdminRectificationsPageContent() {
  const actor = await requireRole("ADMIN", "REGISTRAR");
  const user = await getCurrentUser();
  const canReview = user?.role === "ADMIN";
  const rows = await prisma.rectificationRequest.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      student: { select: { id: true, studentId: true, firstName: true, lastName: true, email: true, phone: true, address: true, gender: true } },
      requester: { select: { email: true } },
      reviewer: { select: { email: true } },
    },
  });

  const grouped = (["PENDING", "APPROVED", "REJECTED"] as const).map((status) => ({
    status,
    rows: rows.filter((r) => r.status === status),
  }));

  return (
    <section className="space-y-6">
      <h1 className="text-xl font-semibold">Rectification Queue</h1>
      <p className="text-sm text-muted-foreground">Reviewer actions are Admin-only. {actor ? "" : ""}</p>
      {grouped.map(({ status, rows: group }) => (
        <div key={status} className="space-y-2">
          <h2 className="font-semibold">{status} ({group.length})</h2>
          {group.map((r) => {
            const changes = (r.changesJson ?? {}) as Record<string, unknown>;
            return (
              <div key={r.id} className="rounded-md border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{r.student.lastName}, {r.student.firstName} ({r.student.studentId})</span>
                  <Badge variant={status === "PENDING" ? "default" : "secondary"}>{status}</Badge>
                  <span className="text-muted-foreground">
                    requested {r.createdAt.toISOString().slice(0, 10)} by {r.requester.email}
                    {r.reviewer ? ` · reviewed by ${r.reviewer.email}` : ""}
                  </span>
                </div>
                <div className="mt-2 grid gap-2 text-xs md:grid-cols-2">
                  <div>
                    <p className="font-medium text-muted-foreground">Current values</p>
                    <pre className="overflow-auto rounded bg-muted p-2">{JSON.stringify(pickCurrent(r.student, changes), null, 2)}</pre>
                  </div>
                  <div>
                    <p className="font-medium text-muted-foreground">Requested changes</p>
                    <pre className="overflow-auto rounded bg-muted p-2">{JSON.stringify(changes, null, 2)}</pre>
                  </div>
                </div>
                {status === "PENDING" && (
                  <div className="mt-2"><RectificationActions id={r.id} canReview={canReview} /></div>
                )}
              </div>
            );
          })}
          {group.length === 0 && <p className="text-sm text-muted-foreground">None.</p>}
        </div>
      ))}
    </section>
  );
}

function pickCurrent(student: Record<string, unknown>, changes: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(changes)) out[key] = student[key] ?? null;
  return out;
}

export default function AdminRectificationsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AdminRectificationsPageContent />
    </Suspense>
  );
}
