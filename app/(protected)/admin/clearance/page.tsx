import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ClearanceRowActions } from "@/components/graduation/graduation-actions";
import type { Role } from "@/generated/prisma/client";

const DEPARTMENT_ROLES: Record<string, Role[]> = {
  LIBRARY: ["LIBRARY", "ADMIN", "REGISTRAR"],
  FINANCE: ["FINANCE", "ADMIN", "REGISTRAR"],
  DEAN: ["DEAN", "ADMIN", "REGISTRAR"],
  REGISTRAR: ["REGISTRAR", "ADMIN"],
};

async function AdminClearancePageContent() {
  await requireRole("ADMIN", "REGISTRAR");
  const user = await getCurrentUser();
  const rows = await prisma.clearanceItem.findMany({
    where: { status: { in: ["PENDING", "BLOCKED"] } },
    orderBy: { application: { appliedAt: "asc" } },
    include: { application: { include: { student: { select: { studentId: true, firstName: true, lastName: true, program: true } } } } },
    take: 500,
  });

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Clearance Queue (all departments)</h1>
      <div className="space-y-2">
        {rows.map((item) => {
          const canAct = !!user && (DEPARTMENT_ROLES[item.department]?.includes(user.role) ?? (user.role === "ADMIN" || user.role === "REGISTRAR"));
          return (
            <div key={item.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
              <span className="font-medium">{item.application.student.lastName}, {item.application.student.firstName} ({item.application.student.studentId})</span>
              <Badge variant={item.status === "BLOCKED" ? "destructive" : "secondary"}>{item.department.replace(/_/g, " ")} · {item.status}</Badge>
              {item.remarks && <span className="text-muted-foreground">{item.remarks}</span>}
              <span className="ml-auto">{item.status === "PENDING" && <ClearanceRowActions applicationId={item.applicationId} department={item.department} canAct={canAct} />}</span>
            </div>
          );
        })}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">Queue clear.</p>}
      </div>
    </section>
  );
}

export default function AdminClearancePage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AdminClearancePageContent />
    </Suspense>
  );
}
