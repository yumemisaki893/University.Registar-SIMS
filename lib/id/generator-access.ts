import type { Role } from "@/generated/prisma/client";

/** Official ID generation (issuance) is restricted to ICT accounts only. */
export const ID_GENERATOR_ROLES: readonly Role[] = ["ICT_ADMIN", "ICT_SENIOR", "SENIOR_ADMIN"] as const;

export function canGenerateIds(role: Role): boolean {
  return ID_GENERATOR_ROLES.includes(role);
}
