import type { Role } from "@/generated/prisma/client";

/** The enrollment flowchart's content/visibility is managed only by Registrar and ICT staff. */
export const ENROLLMENT_FLOWCHART_MANAGER_ROLES: readonly Role[] = [
  "REGISTRAR",
  "DEPARTMENT_REGISTRAR",
  "ICT_ADMIN",
  "ICT_SENIOR",
  "SENIOR_ADMIN",
] as const;

export function canManageEnrollmentFlowchart(role: Role): boolean {
  return ENROLLMENT_FLOWCHART_MANAGER_ROLES.includes(role);
}
