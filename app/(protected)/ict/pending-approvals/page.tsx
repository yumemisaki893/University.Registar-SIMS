import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { RoleAssignmentActions } from "@/components/governance/forms";

async function IctPendingApprovalsPageContent() {
  await requireRole("ICT_ADMIN", "ICT_SENIOR", "ADMIN");
  const rows = await prisma.roleAssignment.findMany({
    where: { status: "PENDING_APPROVAL" },
    orderBy: { assignedAt: "asc" },
    take: 100,
    include: { user: { select: { email: true, name: true } } },
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Pending Role Approvals</h1>
      <p className="text-sm text-muted-foreground">Only ADMIN may approve (ICT_ADMIN cannot approve its own proposals). Proposals arise from ICT_ADMIN assignRole for ADMIN / REGISTRAR_DIRECTOR / ICT_SENIOR and department-leadership roles.</p>
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{r.user.name ?? r.user.email}</span>
            <Badge>{r.role}</Badge>
            <Badge variant="secondary">PENDING APPROVAL</Badge>
            <span className="text-muted-foreground">{r.reason} · {r.assignedAt.toISOString().slice(0, 10)}</span>
            <RoleAssignmentActions assignmentId={r.id} status={r.status} />
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No pending approvals.</p>}
      </div>
    </section>
  );
}

export default function IctPendingApprovalsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IctPendingApprovalsPageContent />
    </Suspense>
  );
}
