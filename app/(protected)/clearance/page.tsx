import { Suspense } from "react";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ClearanceRowActions } from "@/components/graduation/graduation-actions";
import type { ClearanceDepartment, Role } from "@/generated/prisma/client";

const DEPARTMENT_ROLES: Record<string, Role[]> = {
  LIBRARY: ["LIBRARY", "ADMIN", "REGISTRAR"],
  FINANCE: ["FINANCE", "ADMIN", "REGISTRAR"],
  DEAN: ["DEAN", "ADMIN", "REGISTRAR"],
  REGISTRAR: ["REGISTRAR", "ADMIN"],
  STUDENT_AFFAIRS: ["ADMIN", "REGISTRAR"],
  ATHLETICS: ["ADMIN", "REGISTRAR"],
  MEDICAL: ["ADMIN", "REGISTRAR"],
  DORMITORY: ["ADMIN", "REGISTRAR"],
  PROPERTY_CUSTODIAN: ["ADMIN", "REGISTRAR"],
  ADVISER: ["ADMIN", "REGISTRAR"],
};

/** Department signer landing: pending items for departments matching the signer's role. */
async function ClearancePortalPageContent() {
  const actor = await requireUser();
  const departments = (Object.entries(DEPARTMENT_ROLES) as [ClearanceDepartment, Role[]][])
    .filter(([, roles]) => roles.includes(actor.role))
    .map(([d]) => d);
  const rows = await prisma.clearanceItem.findMany({
    where: { department: { in: departments }, status: "PENDING" },
    orderBy: { application: { appliedAt: "asc" } },
    include: { application: { include: { student: { select: { studentId: true, firstName: true, lastName: true, program: true } } } } },
    take: 200,
  });

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Clearance Sign-offs</h1>
      <p className="text-sm text-muted-foreground">Departments for your role ({actor.role}): {departments.join(", ") || "none"} · {rows.length} pending</p>
      <div className="space-y-2">
        {rows.map((item) => (
          <div key={item.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{item.application.student.lastName}, {item.application.student.firstName} ({item.application.student.studentId})</span>
            <Badge variant="outline">{item.department.replace(/_/g, " ")}</Badge>
            <span className="text-muted-foreground">{item.application.student.program} · AY {item.application.academicYear}</span>
            <span className="ml-auto">
              <ClearanceRowActions applicationId={item.applicationId} department={item.department} canAct />
            </span>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">Nothing pending for your departments.</p>}
      </div>
      {(actor.role === "ADMIN" || actor.role === "REGISTRAR") && (
        <p className="text-sm"><a className="underline" href="/admin/clearance">Full cross-department list</a></p>
      )}
    </section>
  );
}

export default function ClearancePortalPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ClearancePortalPageContent />
    </Suspense>
  );
}
