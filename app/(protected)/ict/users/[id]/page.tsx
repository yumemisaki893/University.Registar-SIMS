import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { AssignRoleForm, AssignScopeForm, ChangeNameForm, RevokeScopeButton, RoleAssignmentActions, SetPasswordForm, UserAdminActions } from "@/components/governance/forms";
import { getUser } from "@/lib/governance/accounts";
import { canViewFootprintSync } from "@/lib/governance/footprint-visibility";
import { classifyTarget } from "@/lib/governance/footprint-targets";
import { getActiveDeptScopes, departmentClosure } from "@/lib/governance/scope";

const TABS = ["Profile", "Roles", "Departments", "Access Log", "Audit"] as const;

async function IctUserDetailPageContent({ params, searchParams }: PageProps<"/ict/users/[id]">) {
  const actor = await requireRole("SENIOR_ADMIN");
  const { id } = await params;
  const sp = await searchParams;
  const tab = typeof sp?.tab === "string" ? sp.tab : "Profile";
  const result = await getUser(id).catch(() => null);
  if (!result?.ok) {
    return <p className="text-sm text-destructive">{result && !result.ok ? result.error.message : "User not found or outside your scope."}</p>;
  }
  const user = result.data as {
    id: string; email: string; name: string | null; role: string; isActive: boolean; createdAt: string;
    departmentScopes: Array<{ id: string; departmentId: string; roleInDepartment: string; campusId: string | null; isActive: boolean; department: { code: string; name: string } | null }>;
    roleAssignments: Array<{ id: string; role: string; status: string; reason: string; departmentId: string | null; assignedAt: string }>;
    faculty?: { id: string } | null;
  };
  const [departments, campuses, readLogs, audits] = await Promise.all([
    prisma.department.findMany({ orderBy: { name: "asc" }, select: { id: true, code: true, name: true } }).catch(() => []),
    prisma.institutionCampus.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
    tab === "Access Log" ? prisma.readAccessLog.findMany({ where: { actorId: id }, orderBy: { accessedAt: "desc" }, take: 100 }).catch(() => []) : Promise.resolve([]),
    tab === "Audit" ? prisma.auditLog.findMany({ where: { userId: id }, orderBy: { createdAt: "desc" }, take: 100 }).catch(() => []) : Promise.resolve([]),
  ]);
  const scopes = await getActiveDeptScopes(actor.id).catch(() => []);
  const closure = await departmentClosure(scopes.map((s) => s.departmentId));
  const classification = classifyTarget({ id: user.id, role: user.role, faculty: user.faculty ? { id: user.faculty.id } : null, departmentScopes: user.departmentScopes });
  const canViewFp = canViewFootprintSync(actor, { id: user.id, classification, facultyDepartmentId: null }, closure);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{user.name ?? user.email}</h1>
        <Badge variant="outline">{user.role}</Badge>
        <Badge variant={user.isActive ? "default" : "destructive"}>{user.isActive ? "ACTIVE" : "INACTIVE"}</Badge>
        {canViewFp && actor.id !== user.id && <Link className="text-sm underline" href={`/governance/footprints/${user.id}`}>View footprint</Link>}
      </div>
      <UserAdminActions userId={user.id} isActive={user.isActive} />
      <nav className="flex flex-wrap gap-2 text-sm">
        {TABS.map((t) => <Link key={t} href={`/ict/users/${user.id}?tab=${encodeURIComponent(t)}`} className={tab === t ? "font-semibold underline" : "underline"}>{t}</Link>)}
      </nav>

      {tab === "Profile" && (
        <div className="space-y-4">
          <div className="grid gap-2 rounded-md border p-4 text-sm sm:grid-cols-2">
            <p><strong>Email:</strong> {user.email}</p>
            <p><strong>Primary role:</strong> {user.role}</p>
            <p><strong>Created:</strong> {String(user.createdAt).slice(0, 10)}</p>
            <p><strong>Footprint class:</strong> {classification}</p>
          </div>
          <ChangeNameForm userId={user.id} initialName={user.name} />
          <SetPasswordForm userId={user.id} />
        </div>
      )}
      {tab === "Roles" && (
        <div className="space-y-3">
          <AssignRoleForm userId={user.id} departments={departments.map((d) => ({ id: d.id, code: d.code }))} />
          {user.roleAssignments.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
              <span className="font-medium">{r.role}</span>
              <Badge variant={r.status === "ACTIVE" ? "default" : r.status === "PENDING_APPROVAL" ? "secondary" : "destructive"}>{r.status.replace(/_/g, " ")}</Badge>
              <span className="text-muted-foreground">{r.reason} · {String(r.assignedAt).slice(0, 10)}</span>
              <RoleAssignmentActions assignmentId={r.id} status={r.status} />
            </div>
          ))}
          {user.roleAssignments.length === 0 && <p className="text-sm text-muted-foreground">No role assignments in the ledger.</p>}
        </div>
      )}
      {tab === "Departments" && (
        <div className="space-y-3">
          <AssignScopeForm userId={user.id} departments={departments.map((d) => ({ id: d.id, code: d.code }))} campuses={campuses} />
          {user.departmentScopes.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
              <span className="font-medium">{s.department?.code ?? s.departmentId}</span>
              <Badge variant="outline">{s.roleInDepartment}</Badge>
              <Badge variant={s.isActive ? "default" : "secondary"}>{s.isActive ? "ACTIVE" : "REVOKED"}</Badge>
              {s.isActive && <RevokeScopeButton scopeId={s.id} />}
            </div>
          ))}
        </div>
      )}
      {tab === "Access Log" && (
        <div className="space-y-1">
          {readLogs.map((r) => (
            <div key={r.id} className="rounded border p-2 font-mono text-xs">{r.accessedAt.toISOString()} · {r.action} · {r.entityType} · {r.outcome}</div>
          ))}
          {readLogs.length === 0 && <p className="text-sm text-muted-foreground">No read-access rows for this user.</p>}
        </div>
      )}
      {tab === "Audit" && (
        <div className="space-y-1">
          {audits.map((a) => (
            <div key={a.id} className="rounded border p-2 font-mono text-xs">{a.createdAt.toISOString()} · {a.action} · {a.entity} · {a.outcome ?? "SUCCESS"}</div>
          ))}
          {audits.length === 0 && <p className="text-sm text-muted-foreground">No audit rows for this user.</p>}
        </div>
      )}
    </section>
  );
}

export default function IctUserDetailPage(props: Parameters<typeof IctUserDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IctUserDetailPageContent {...props} />
    </Suspense>
  );
}
