import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { CAPABILITIES } from "@/lib/governance/permissions";

const MATRIX_ROWS: Array<[string, string[]]> = [
  ["Create / deactivate User accounts", ["ICT_ADMIN", "ADMIN"]],
  ["Assign / revoke roles (RoleAssignment)", ["ICT_ADMIN", "ADMIN"]],
  ["Assign / revoke UserDepartmentScope", ["ICT_ADMIN", "ADMIN"]],
  ["Create / rename / deactivate Department (College)", ["ICT_ADMIN", "ADMIN"]],
  ["Create Program", ["ICT_ADMIN", "ADMIN", "DEPARTMENT_ADMIN (scoped)"]],
  ["Map ProgramCampusOffering", ["ICT_ADMIN", "ADMIN", "DEPARTMENT_ADMIN (scoped)"]],
  ["Assign College head (academic appointment)", ["ADMIN"]],
  ["Reset password / force logout / MFA", ["ICT_ADMIN", "ADMIN"]],
  ["Configure system-wide integrations", ["ICT_ADMIN", "ADMIN"]],
  ["View audit log", ["ICT_ADMIN", "ICT_SENIOR", "ADMIN", "REGISTRAR_DIRECTOR", "REGISTRAR (scoped)", "DEPARTMENT_ADMIN (scoped)", "DEPARTMENT_REGISTRAR (scoped)"]],
  ["View read-access log", ["ICT_ADMIN", "ICT_SENIOR", "ADMIN", "REGISTRAR_DIRECTOR"]],
  ["View registrar staff footprints", ["ICT_ADMIN", "ICT_SENIOR", "ADMIN", "REGISTRAR_DIRECTOR"]],
  ["View instructor footprints", ["ICT_ADMIN", "ICT_SENIOR", "ADMIN", "REGISTRAR_DIRECTOR", "DEPARTMENT_ADMIN/HEAD (own dept)"]],
  ["View ICT staff footprints", ["ICT_ADMIN", "ICT_SENIOR", "ADMIN"]],
  ["Create / edit Subject, Section", ["ADMIN", "REGISTRAR_DIRECTOR", "REGISTRAR (scoped)", "DEPARTMENT_ADMIN (scoped)"]],
  ["Approve / reject grade submissions", ["ADMIN", "REGISTRAR_DIRECTOR", "REGISTRAR (scoped)", "DEPARTMENT_REGISTRAR (scoped)"]],
  ["Issue / revoke credentials", ["ADMIN", "REGISTRAR_DIRECTOR", "REGISTRAR (scoped)", "DEPARTMENT_REGISTRAR (scoped)"]],
  ["Read medical records (50/day cap everyone)", ["ADMIN", "REGISTRAR_DIRECTOR"]],
  ["Sign documents", ["ADMIN", "REGISTRAR_DIRECTOR", "REGISTRAR"]],
  ["Override grades", ["ADMIN"]],
];

async function IctRolesPageContent() {
  await requireRole("ICT_ADMIN", "ICT_SENIOR", "ADMIN");
  const counts = await prisma.user.groupBy({ by: ["role"], _count: true }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Roles & Capability Matrix</h1>
      <p className="text-sm text-muted-foreground">
        Source: <span className="font-mono">lib/governance/permissions.ts</span>. ICT_ADMIN is technical, not academic — it cannot approve grades, read medical records, sign documents, or issue credentials.
        Capabilities in code: {Object.values(CAPABILITIES).join(", ")}.
      </p>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Capability</th><th className="p-2">Roles</th></tr></thead>
          <tbody>
            {MATRIX_ROWS.map(([cap, roles]) => (
              <tr key={cap} className="border-b last:border-0"><td className="p-2 font-medium">{cap}</td><td className="p-2">{roles.join(" · ")}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="space-y-1">
        <h2 className="font-semibold">User counts by primary role</h2>
        {counts.map((c) => <p key={c.role} className="text-sm">{c.role}: {c._count}</p>)}
      </div>
    </section>
  );
}

export default function IctRolesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IctRolesPageContent />
    </Suspense>
  );
}
