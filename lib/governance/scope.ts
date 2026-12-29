import { prisma } from "@/lib/prisma";
import { ForbiddenError } from "@/lib/auth/errors";
import { assertCampusAccess as assertCampusAccessPhase12 } from "@/lib/campus/scope";
import { CampusAccessDeniedError, DepartmentAccessDeniedError } from "@/lib/governance/errors";
import { GLOBAL_CAMPUS_ROLES, GLOBAL_DEPARTMENT_ROLES } from "@/lib/governance/permissions";
import type { Role } from "@/generated/prisma/client";

export type ActorLike = { id: string; role: string };

export type DeptScope = { departmentId: string; campusId: string | null; roleInDepartment: string };

export async function getActiveDeptScopes(userId: string): Promise<DeptScope[]> {
  const now = new Date();
  const rows = await prisma.userDepartmentScope.findMany({
    where: { userId, isActive: true, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    select: { departmentId: true, campusId: true, roleInDepartment: true },
  }).catch(() => []);
  return rows;
}

/** Department ids + descendant departments (college scope covers sub-departments). */
export async function departmentClosure(departmentIds: string[]): Promise<Set<string>> {
  const out = new Set(departmentIds);
  if (!departmentIds.length) return out;
  const all = await prisma.department.findMany({ select: { id: true, parentId: true } }).catch(() => []);
  let grew = true;
  while (grew) {
    grew = false;
    for (const d of all) {
      if (d.parentId && out.has(d.parentId) && !out.has(d.id)) { out.add(d.id); grew = true; }
    }
  }
  return out;
}

/**
 * Accessible department ids for list filtering.
 * Returns null = unrestricted (global roles), otherwise the closure of scoped departments.
 */
export async function accessibleDepartmentIds(actor: ActorLike): Promise<Set<string> | null> {
  if ((GLOBAL_DEPARTMENT_ROLES as readonly string[]).includes(actor.role)) return null;
  if (actor.role === "ICT_ADMIN" || actor.role === "ICT_SENIOR") return null; // technical oversight surfaces gate by requireRole instead
  const scopes = await getActiveDeptScopes(actor.id);
  if (scopes.length === 0) {
    if (actor.role === "FACULTY") {
      const faculty = await prisma.faculty.findFirst({ where: { userId: actor.id }, select: { departmentId: true } }).catch(() => null);
      if (faculty?.departmentId) return departmentClosure([faculty.departmentId]);
    }
    return new Set();
  }
  return departmentClosure(scopes.map((s) => s.departmentId));
}

export async function accessibleCampusIds(actor: ActorLike): Promise<Set<string> | null> {
  if ((GLOBAL_CAMPUS_ROLES as readonly string[]).includes(actor.role)) return null;
  const scopes = await getActiveDeptScopes(actor.id);
  const restricted = scopes.filter((s) => s.campusId).map((s) => s.campusId as string);
  if (restricted.length) return new Set(restricted);
  return null;
}

/**
 * Hard department boundary. Null departmentId (legacy rows) is visible only to
 * global department roles. Throws DepartmentAccessDeniedError (403, stable code).
 */
export async function assertDepartmentAccess(actor: ActorLike, departmentId: string | null | undefined): Promise<void> {
  if ((GLOBAL_DEPARTMENT_ROLES as readonly string[]).includes(actor.role)) return;
  if (!departmentId) throw new DepartmentAccessDeniedError("This record has no department assignment; only global registry roles may access it.");
  const allowed = await accessibleDepartmentIds(actor);
  if (allowed === null) return; // ICT oversight roles — academic actions gate by requireRole separately
  if (!allowed.has(departmentId)) throw new DepartmentAccessDeniedError();
}

export async function assertCampusAccess(actor: ActorLike & { role: Role }, campusId: string | null | undefined): Promise<void> {
  if (!campusId) return;
  if ((GLOBAL_CAMPUS_ROLES as readonly string[]).includes(actor.role)) return;
  const scoped = await accessibleCampusIds(actor);
  if (scoped && !scoped.has(campusId)) throw new CampusAccessDeniedError();
  if (scoped) return;
  try {
    await assertCampusAccessPhase12(actor.role, campusId);
  } catch (err) {
    if (err instanceof ForbiddenError) throw new CampusAccessDeniedError(err.message);
    throw err;
  }
}

/**
 * ProgramCampusOffering is the source of truth for campus validity.
 * Programs with no Program row (legacy free-text) are not constrained here.
 */
export async function assertProgramOfferedAtCampus(programCodeOrName: string, campusId: string | null | undefined): Promise<void> {
  if (!campusId) return;
  const program = await prisma.program.findFirst({
    where: { OR: [{ code: programCodeOrName }, { name: programCodeOrName }], isActive: true },
    select: { id: true },
  }).catch(() => null);
  if (!program) return;
  const offering = await prisma.programCampusOffering.findUnique({
    where: { programId_campusId: { programId: program.id, campusId } },
    select: { id: true, isActive: true },
  }).catch(() => null);
  if (!offering?.isActive) {
    const e = new Error(`Program ${programCodeOrName} is not offered at this campus.`);
    Object.assign(e, { code: "PROGRAM_NOT_OFFERED_AT_CAMPUS", status: 422 });
    throw e;
  }
}

/** Resolve department/campus audit context from a payload (spec §7). */
export function resolveScopeContext(payload: { departmentId?: string | null; campusId?: string | null; [k: string]: unknown }): { departmentId: string | null; campusId: string | null } {
  return {
    departmentId: typeof payload.departmentId === "string" ? payload.departmentId : null,
    campusId: typeof payload.campusId === "string" ? payload.campusId : null,
  };
}

/** Dev-mode warning helper for scoped actions that omit scope context (spec §7). */
export function warnIfScopedMissing(action: string, departmentId?: string | null, campusId?: string | null): void {
  if (process.env.NODE_ENV !== "production" && (!departmentId || !campusId)) {
    console.warn(`[governance] scoped action ${action} missing departmentId/campusId in withAudit context`);
  }
}
