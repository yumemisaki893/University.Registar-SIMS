/**
 * Target classification for footprint visibility (spec §8). Pure functions over
 * a loaded user shape — callers load User + Faculty + department scopes.
 */
export type FootprintClass = "ADMIN" | "ICT_STAFF" | "REGISTRAR_STAFF" | "INSTRUCTOR" | "STUDENT" | "PARENT" | "OTHER";

export type ClassifiableUser = {
  id: string;
  role: string;
  faculty?: { id: string; departmentId?: string | null } | null;
  departmentScopes?: Array<{ roleInDepartment: string; departmentId: string }> | null;
};

export const REGISTRAR_STAFF_ROLES = ["REGISTRAR", "REGISTRAR_DIRECTOR", "DEPARTMENT_REGISTRAR", "DEPARTMENT_ADMIN"] as const;
export const ICT_STAFF_ROLES = ["ICT_ADMIN", "ICT_SENIOR"] as const;

export function classifyTarget(user: ClassifiableUser): FootprintClass {
  if (user.role === "ADMIN") return "ADMIN";
  if ((ICT_STAFF_ROLES as readonly string[]).includes(user.role)) return "ICT_STAFF";
  if ((REGISTRAR_STAFF_ROLES as readonly string[]).includes(user.role)) return "REGISTRAR_STAFF";
  if (user.departmentScopes?.some((s) => s.roleInDepartment === "REGISTRAR" || s.roleInDepartment === "ADMIN")) return "REGISTRAR_STAFF";
  if (user.faculty) return "INSTRUCTOR";
  if (user.role === "STUDENT") return "STUDENT";
  if (user.role === "PARENT") return "PARENT";
  if (user.role === "FACULTY") return "INSTRUCTOR";
  return "OTHER";
}
