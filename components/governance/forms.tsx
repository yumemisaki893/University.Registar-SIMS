"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  createUser, deactivateUser, reactivateUser, resetUserPassword, setUserPassword, forceUserLogout, updateUserName,
  assignRole, approveRoleAssignment, revokeRole, assignDepartmentScope, revokeDepartmentScope, createAccessLimit,
} from "@/lib/governance/accounts";
import {
  exportActorFootprint, getActorFootprint,
} from "@/lib/governance/footprints";
import {
  createCollege, createSubDepartment, updateCollege, deactivateCollege, assignCollegeHead,
  createProgram, attachProgramToCampus, detachProgramFromCampus,
} from "@/lib/governance/departments";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";
type Res = { ok: boolean; error?: { message: string } };

export function useGovRun() {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  async function run(label: string, fn: () => Promise<Res>) {
    const res = await fn();
    setMsg(res.ok ? `${label} done.` : res.error?.message ?? "Failed.");
    if (res.ok) { toast.success(label); router.refresh(); }
    else toast.error(res.error?.message ?? "Failed");
    return res;
  }
  return { msg, setMsg, run, router };
}

const gridForm = "grid gap-2 rounded-md border p-3 sm:grid-cols-3";
const num = (fd: FormData, k: string) => { const v = fd.get(k); return v === null || v === "" ? undefined : Number(v); };
const str = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? "").trim(); return v || undefined; };

const GRANTABLE_NOTE: Record<string, string> = {
  ADMIN: "ADMIN can only be granted by an existing ADMIN. ICT_ADMIN proposals go to PENDING_APPROVAL.",
  REGISTRAR_DIRECTOR: "REGISTRAR_DIRECTOR is granted by ADMIN only; ICT_ADMIN proposals go to PENDING_APPROVAL.",
  ICT_SENIOR: "ICT_SENIOR is granted by ADMIN after ICT_ADMIN proposal (PENDING_APPROVAL).",
  DEPARTMENT_REGISTRAR: "ICT_ADMIN assignRole proposals require ADMIN approval; account creation provisions ACTIVE immediately.",
  DEPARTMENT_ADMIN: "ICT_ADMIN assignRole proposals require ADMIN approval; account creation provisions ACTIVE immediately.",
  DEPARTMENT_HEAD: "ICT_ADMIN assignRole proposals require ADMIN approval; account creation provisions ACTIVE immediately.",
};

export function CreateUserForm({ departments, campuses }: { departments: Array<{ id: string; code: string; name: string }>; campuses: Array<{ id: string; code: string }> }) {
  const { run, msg, setMsg } = useGovRun();
  const [role, setRole] = useState("");
  return (
    <form className={gridForm} action={async (fd) => {
      const deptIds = departments.filter((d) => fd.get(`dept-${d.id}`) === "on").map((d) => d.id);
      await run("User created", async () => {
        const res = await createUser({
          email: String(fd.get("email")), username: String(fd.get("username") || "") || undefined, firstName: String(fd.get("firstName")), lastName: String(fd.get("lastName")),
          role: String(fd.get("role")), departmentIds: deptIds.length ? deptIds : undefined,
          campusId: str(fd, "campusId"), reason: String(fd.get("reason")),
        });
        if (res.ok && "setupLink" in res.data && res.data.setupLink) setMsg(`User created. Password-setup link: ${res.data.setupLink}`);
        return res;
      });
    }}>
      <p className="font-semibold sm:col-span-3">Create account</p>
      <label className="block space-y-1 text-sm">Email<Input name="email" type="email" required /></label>
      <label className="block space-y-1 text-sm">Username (optional)<Input name="username" placeholder="e.g. j.dela.cruz" autoComplete="off" /></label>
      <label className="block space-y-1 text-sm">First name<Input name="firstName" required /></label>
      <label className="block space-y-1 text-sm">Last name<Input name="lastName" required /></label>
      <label className="block space-y-1 text-sm">Role<select name="role" className={selectCls} required value={role} onChange={(e) => setRole(e.target.value)}>
        <option value="">— select —</option>
        {["DEPARTMENT_REGISTRAR", "DEPARTMENT_ADMIN", "DEPARTMENT_HEAD", "OBSERVER", "FACULTY", "STUDENT", "REGISTRAR", "REGISTRAR_DIRECTOR", "ICT_ADMIN", "ICT_SENIOR", "ADMIN", "SENIOR_ADMIN"].map((r) => <option key={r}>{r}</option>)}
      </select></label>
      <label className="block space-y-1 text-sm">Campus (scope restriction)<select name="campusId" className={selectCls} defaultValue=""><option value="">— any campus in department —</option>{campuses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Reason (required)<Input name="reason" required placeholder="e.g. CEA registrar vacancy" /></label>
      <div className="sm:col-span-3">
        <p className="text-sm font-medium">Department scopes</p>
        <div className="mt-1 flex flex-wrap gap-3">
          {departments.map((d) => (
            <label key={d.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name={`dept-${d.id}`} /> {d.code} — {d.name}</label>
          ))}
        </div>
      </div>
      {GRANTABLE_NOTE[role] && <p className="text-xs text-amber-700 dark:text-amber-300 sm:col-span-3">{GRANTABLE_NOTE[role]}</p>}
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create account</Button></div>
    </form>
  );
}

export function ChangeNameForm({ userId, initialName }: { userId: string; initialName: string | null }) {
  const { run, msg } = useGovRun();
  return (
    <form className="space-y-2 rounded-md border p-3" action={async (fd) => {
      const name = String(fd.get("name") ?? "").trim();
      if (!name) return;
      await run("Name updated", async () => updateUserName(userId, name));
    }}>
      <label className="block space-y-1 text-sm">Display name (SENIOR_ADMIN only)
        <Input name="name" defaultValue={initialName ?? ""} required placeholder="Full name" />
      </label>
      <Button type="submit">Change name</Button>
      {msg && <p className="text-xs text-muted-foreground">{msg}</p>}
    </form>
  );
}

export function SetPasswordForm({ userId }: { userId: string }) {
  const { run, msg } = useGovRun();
  return (
    <form className="space-y-2 rounded-md border p-3" action={async (fd) => {
      const pw = String(fd.get("newPassword") ?? "").trim();
      const confirm = String(fd.get("confirmPassword") ?? "").trim();
      if (!pw || pw.length < 10) { return; }
      if (pw !== confirm) { return; }
      await run("Password set — all existing sessions invalidated", () => setUserPassword(userId, pw));
    }}>
      <label className="block space-y-1 text-sm">New password (SENIOR_ADMIN only, takes effect immediately)
        <Input name="newPassword" type="password" required minLength={10} placeholder="Min. 10 characters" />
      </label>
      <label className="block space-y-1 text-sm">Confirm new password
        <Input name="confirmPassword" type="password" required minLength={10} />
      </label>
      <Button type="submit">Set password</Button>
      {msg && <p className="text-xs text-muted-foreground">{msg}</p>}
    </form>
  );
}

export function UserAdminActions({ userId, isActive }: { userId: string; isActive: boolean }) {
  const { run, msg } = useGovRun();
  return (
    <span className="inline-flex flex-wrap gap-1">
      {isActive ? (
        <Button size="sm" variant="outline" onClick={async () => { const r = window.prompt("Deactivation reason (min 5 chars)"); if (r) await run("User deactivated", () => deactivateUser(userId, r)); }}>Deactivate</Button>
      ) : (
        <Button size="sm" onClick={() => void run("User reactivated", () => reactivateUser(userId))}>Reactivate</Button>
      )}
      <Button size="sm" variant="outline" onClick={() => void run("Password reset link generated", () => resetUserPassword(userId))}>Reset password</Button>
      <Button size="sm" variant="outline" onClick={() => void run("User forced logout (sessions invalidated)", () => forceUserLogout(userId))}>Force logout</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function AssignRoleForm({ userId, departments }: { userId: string; departments: Array<{ id: string; code: string }> }) {
  const { run, msg } = useGovRun();
  const [role, setRole] = useState("");
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Role assignment created", () => assignRole({
        userId, role: String(fd.get("role")), departmentId: str(fd, "departmentId"),
        reason: String(fd.get("reason")),
      }));
    }}>
      <label className="block space-y-1 text-sm">Role<select name="role" className={selectCls} required value={role} onChange={(e) => setRole(e.target.value)}>
        <option value="">— select —</option>
        {["DEPARTMENT_REGISTRAR", "DEPARTMENT_ADMIN", "DEPARTMENT_HEAD", "OBSERVER", "FACULTY", "REGISTRAR", "REGISTRAR_DIRECTOR", "ICT_SENIOR", "ICT_ADMIN", "ADMIN"].map((r) => <option key={r}>{r}</option>)}
      </select></label>
      <label className="block space-y-1 text-sm">Department<select name="departmentId" className={selectCls} defaultValue=""><option value="">— global —</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Reason<Input name="reason" required /></label>
      <Button type="submit" size="sm" variant="outline">Assign role</Button>
      {GRANTABLE_NOTE[role] && <span className="text-xs text-amber-700 dark:text-amber-300">{GRANTABLE_NOTE[role]}</span>}
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function RoleAssignmentActions({ assignmentId, status }: { assignmentId: string; status: string }) {
  const { run } = useGovRun();
  return (
    <span className="inline-flex gap-1">
      {status === "PENDING_APPROVAL" && (
        <>
          <Button size="sm" onClick={() => void run("Assignment approved", () => approveRoleAssignment(assignmentId, "APPROVED"))}>Approve</Button>
          <Button size="sm" variant="outline" onClick={() => void run("Assignment rejected", () => approveRoleAssignment(assignmentId, "REJECTED"))}>Reject</Button>
        </>
      )}
      {status === "ACTIVE" && (
        <Button size="sm" variant="outline" onClick={async () => { const r = window.prompt("Revocation reason (min 5 chars)"); if (r) await run("Role revoked", () => revokeRole(assignmentId, r)); }}>Revoke</Button>
      )}
    </span>
  );
}

export function AssignScopeForm({ userId, departments, campuses }: { userId: string; departments: Array<{ id: string; code: string }>; campuses: Array<{ id: string; code: string }> }) {
  const { run, msg } = useGovRun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Department scope assigned", () => assignDepartmentScope({
        userId, departmentId: String(fd.get("departmentId")), roleInDepartment: String(fd.get("roleInDepartment")),
        campusId: str(fd, "campusId"), reason: String(fd.get("reason")), expiresAt: str(fd, "expiresAt"),
      }));
    }}>
      <label className="block space-y-1 text-sm">Department<select name="departmentId" className={selectCls} required>{departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Scope role<select name="roleInDepartment" className={selectCls}>{["REGISTRAR", "ADMIN", "HEAD", "OBSERVER", "FACULTY", "ICT_SUPPORT"].map((r) => <option key={r}>{r}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Campus<select name="campusId" className={selectCls} defaultValue=""><option value="">— any —</option>{campuses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Expires<Input name="expiresAt" type="date" /></label>
      <label className="block space-y-1 text-sm">Reason<Input name="reason" required /></label>
      <Button type="submit" size="sm" variant="outline">Assign scope</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function RevokeScopeButton({ scopeId }: { scopeId: string }) {
  const { run } = useGovRun();
  return <Button size="sm" variant="outline" onClick={async () => { const r = window.prompt("Revocation reason"); if (r) await run("Scope revoked", () => revokeDepartmentScope(scopeId, r)); }}>Revoke</Button>;
}

export function CollegeForm({ campuses, parentId }: { campuses: Array<{ id: string; code: string }>; parentId?: string }) {
  const { run, msg } = useGovRun();
  return (
    <form className={gridForm} action={async (fd) => {
      const payload = {
        code: String(fd.get("code")), name: String(fd.get("name")), shortName: str(fd, "shortName"),
        campusId: String(fd.get("campusId")), contactEmail: str(fd, "contactEmail"),
        contactPhone: str(fd, "contactPhone"), officeLocation: str(fd, "officeLocation"), reason: String(fd.get("reason")),
        ...(parentId ? { parentCollegeId: parentId } : {}),
      };
      await run(parentId ? "Department created" : "College created", () => (parentId ? createSubDepartment(payload) : createCollege(payload)));
    }}>
      <p className="font-semibold sm:col-span-3">{parentId ? "New sub-department" : "New College"}</p>
      <label className="block space-y-1 text-sm">Code<Input name="code" required /></label>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Short name<Input name="shortName" /></label>
      <label className="block space-y-1 text-sm">Campus<select name="campusId" className={selectCls} required>{campuses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Contact email<Input name="contactEmail" type="email" /></label>
      <label className="block space-y-1 text-sm">Contact phone<Input name="contactPhone" /></label>
      <label className="block space-y-1 text-sm">Office location<Input name="officeLocation" /></label>
      <label className="block space-y-1 text-sm">Reason<Input name="reason" required /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">{parentId ? "Create department" : "Create College"}</Button></div>
    </form>
  );
}

export function ProgramForm({ departments }: { departments: Array<{ id: string; code: string }> }) {
  const { run, msg } = useGovRun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Program created", () => createProgram({
        code: String(fd.get("code")), name: String(fd.get("name")), departmentId: String(fd.get("departmentId")), degreeType: str(fd, "degreeType"),
      }));
    }}>
      <label className="block space-y-1 text-sm">Code<Input name="code" required /></label>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Department<select name="departmentId" className={selectCls} required>{departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Degree type<Input name="degreeType" /></label>
      <Button type="submit" size="sm" variant="outline">Create program</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function AttachCampusForm({ programId, campuses }: { programId: string; campuses: Array<{ id: string; code: string }> }) {
  const { run, msg } = useGovRun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Program attached to campus", () => attachProgramToCampus(programId, String(fd.get("campusId")), { openingYear: num(fd, "openingYear") }));
    }}>
      <label className="block space-y-1 text-sm">Campus<select name="campusId" className={selectCls} required>{campuses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Opening year<Input name="openingYear" type="number" /></label>
      <Button type="submit" size="sm" variant="outline">Attach</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function DetachCampusButton({ offeringId }: { offeringId: string }) {
  const { run } = useGovRun();
  return <Button size="sm" variant="outline" onClick={async () => { const r = window.prompt("Detach reason (min 5 chars)"); if (r) await run("Detached", () => detachProgramFromCampus(offeringId, r)); }}>Detach</Button>;
}

export function AssignHeadForm({ collegeId, faculty }: { collegeId: string; faculty: Array<{ id: string; label: string }> }) {
  const { run, msg } = useGovRun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("College head assigned", () => assignCollegeHead(collegeId, String(fd.get("facultyId"))));
    }}>
      <label className="block space-y-1 text-sm">Faculty (ADMIN only)<select name="facultyId" className={selectCls} required>{faculty.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
      <Button type="submit" size="sm" variant="outline">Assign head</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function DeactivateCollegeButton({ id }: { id: string }) {
  const { run } = useGovRun();
  return <Button size="sm" variant="outline" onClick={async () => { const r = window.prompt("Deactivation reason"); if (r) await run("College deactivated", () => deactivateCollege(id, r)); }}>Deactivate</Button>;
}

export function AccessLimitForm({ users, departments, campuses }: { users: Array<{ id: string; label: string }>; departments: Array<{ id: string; code: string }>; campuses: Array<{ id: string; code: string }> }) {
  const { run, msg } = useGovRun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Access limit created", () => createAccessLimit({
        userId: str(fd, "userId"), role: str(fd, "role"), departmentId: str(fd, "departmentId"), campusId: str(fd, "campusId"),
        actionType: String(fd.get("actionType")), windowMinutes: Number(fd.get("windowMinutes") || 1440),
        maxCount: Number(fd.get("maxCount")), reason: String(fd.get("reason")),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Create access limit / override (medical.view default 50/day applies to everyone)</p>
      <label className="block space-y-1 text-sm">Specific user<select name="userId" className={selectCls} defaultValue=""><option value="">— none —</option>{users.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Role<Input name="role" placeholder="e.g. ADMIN" /></label>
      <label className="block space-y-1 text-sm">Action type<Input name="actionType" required defaultValue="medical.view" /></label>
      <label className="block space-y-1 text-sm">Department<select name="departmentId" className={selectCls} defaultValue=""><option value="">—</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Campus<select name="campusId" className={selectCls} defaultValue=""><option value="">—</option>{campuses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Max count<Input name="maxCount" type="number" min={1} required /></label>
      <label className="block space-y-1 text-sm">Window (minutes)<Input name="windowMinutes" type="number" min={1} defaultValue={1440} /></label>
      <label className="block space-y-1 text-sm">Reason<Input name="reason" required /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create limit</Button></div>
    </form>
  );
}

export function FootprintExportButton({ targetUserId }: { targetUserId: string }) {
  const { run, msg } = useGovRun();
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" onClick={async () => {
        await run("Footprint exported", async () => {
          const res = await exportActorFootprint(targetUserId, {}, "csv");
          if (res.ok) {
            const blob = new Blob([res.data.content], { type: "text/csv" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `footprint-${targetUserId}.csv`;
            a.click();
            URL.revokeObjectURL(url);
          }
          return res;
        });
      }}>Export CSV</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function FootprintProbeButton({ targetUserId }: { targetUserId: string }) {
  const { run, msg } = useGovRun();
  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" variant="outline" onClick={() => void run("Footprint viewed (server-enforced)", () => getActorFootprint(targetUserId).then((r) => ({ ok: r.ok, error: r.ok ? undefined : r.error })))}>View footprint</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
