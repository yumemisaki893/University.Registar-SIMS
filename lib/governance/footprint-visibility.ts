import type { FootprintClass } from "@/lib/governance/footprint-targets";
import { getActiveDeptScopes, departmentClosure } from "@/lib/governance/scope";

export type FootprintActor = { id: string; role: string };
export type FootprintTargetInfo = {
  id: string;
  classification: FootprintClass;
  facultyDepartmentId?: string | null;
};

/**
 * Asymmetric footprint visibility (spec §8) — enforced server-side on every
 * footprint read. Faculty/students see only themselves; ICT_ADMIN/ICT_SENIOR
 * see registrar + instructor + ICT staff; REGISTRAR_DIRECTOR sees registrar +
 * instructor; DEPARTMENT_ADMIN/HEAD see own-department faculty only;
 * ADMIN sees everyone. ADMIN targets are visible only to ADMIN.
 */
export async function canViewFootprint(actor: FootprintActor, target: FootprintTargetInfo): Promise<boolean> {
  if (actor.id === target.id) return true;
  if (actor.role === "ADMIN") return true;
  if (actor.role === "ICT_ADMIN" || actor.role === "ICT_SENIOR") {
    return target.classification === "REGISTRAR_STAFF" || target.classification === "INSTRUCTOR" || target.classification === "ICT_STAFF";
  }
  if (actor.role === "REGISTRAR_DIRECTOR") {
    return target.classification === "REGISTRAR_STAFF" || target.classification === "INSTRUCTOR";
  }
  if (actor.role === "DEPARTMENT_ADMIN" || actor.role === "DEPARTMENT_HEAD") {
    if (target.classification !== "INSTRUCTOR") return false;
    if (!target.facultyDepartmentId) return false;
    const scopes = await getActiveDeptScopes(actor.id);
    const closure = await departmentClosure(scopes.map((s) => s.departmentId));
    return closure.has(target.facultyDepartmentId);
  }
  return false;
}

/** Synchronous variant when the caller already resolved department closure. */
export function canViewFootprintSync(actor: FootprintActor, target: FootprintTargetInfo, actorDeptClosure?: Set<string>): boolean {
  if (actor.id === target.id) return true;
  if (actor.role === "ADMIN") return true;
  if (actor.role === "ICT_ADMIN" || actor.role === "ICT_SENIOR") {
    return target.classification === "REGISTRAR_STAFF" || target.classification === "INSTRUCTOR" || target.classification === "ICT_STAFF";
  }
  if (actor.role === "REGISTRAR_DIRECTOR") {
    return target.classification === "REGISTRAR_STAFF" || target.classification === "INSTRUCTOR";
  }
  if (actor.role === "DEPARTMENT_ADMIN" || actor.role === "DEPARTMENT_HEAD") {
    return target.classification === "INSTRUCTOR" && Boolean(target.facultyDepartmentId) && Boolean(actorDeptClosure?.has(target.facultyDepartmentId as string));
  }
  return false;
}
