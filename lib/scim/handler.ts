import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";

export const SCIM_USER_SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:User";
export const SCIM_GROUP_SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:Group";
export const SCIM_LIST_SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:ListResponse";

export function scimError(status: number, detail: string): Response {
  return Response.json({ schemas: ["urn:ietf:params:scim:api:messages:2.0:Error"], status, detail }, { status });
}

export async function authenticateScim(req: Request, basePath: string) {
  const config = await prisma.scimConfiguration.findFirst({ where: { basePath, isActive: true } }).catch(() => null);
  if (!config) return { error: scimError(404, "SCIM configuration not found.") };
  const header = req.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  const hash = token ? createHash("sha256").update(token).digest("hex") : "";
  if (!token || hash !== config.bearerTokenHash) {
    return { error: scimError(401, "Invalid bearer token.") };
  }
  // Rate limit: 1000/min per token (counted on sync logs in the last minute).
  const since = new Date(Date.now() - 60000);
  const count = await prisma.scimSyncLog.count({ where: { configurationId: config.id, occurredAt: { gte: since } } }).catch(() => 0);
  if (count >= 1000) return { error: scimError(429, "Rate limit exceeded (1000/min).") };
  return { config };
}

export async function logScim(configId: string, operation: string, resourceId: string, status: string, detail?: unknown): Promise<void> {
  await prisma.scimSyncLog.create({
    data: { configurationId: configId, operation, resourceId, status, detailJson: (detail ?? null) as never },
  }).catch(() => undefined);
  void writeAudit({ actorId: null, action: operation === "user.create" ? "identity.scim.user.create" : operation === "user.disable" ? "identity.scim.user.disable" : operation === "user.update" ? "identity.scim.user.update" : "identity.scim.group.sync", entityType: "User", entityId: resourceId, contextJson: { configId, status } }).catch(() => undefined);
  await prisma.scimConfiguration.update({ where: { id: configId }, data: { lastSyncAt: new Date(), lastSyncStatus: status } }).catch(() => undefined);
}

export function toScimUser(u: { id: string; email: string; name: string | null; role: string; isActive: boolean; createdAt: Date; updatedAt: Date }): Record<string, unknown> {
  const parts = (u.name ?? "").split(" ");
  return {
    schemas: [SCIM_USER_SCHEMA],
    id: u.id,
    externalId: u.id,
    userName: u.email,
    name: { givenName: parts[0] ?? "", familyName: parts.slice(1).join(" ") || (parts[0] ?? ""), formatted: u.name ?? u.email },
    displayName: u.name ?? u.email,
    emails: [{ value: u.email, primary: true, type: "work" }],
    active: u.isActive,
    roles: [{ value: u.role }],
    groups: [{ value: u.role, display: u.role }],
    meta: { resourceType: "User", created: u.createdAt.toISOString(), lastModified: u.updatedAt.toISOString() },
  };
}

export const VALID_ROLES = ["ADMIN", "REGISTRAR", "STUDENT", "FACULTY", "DEAN", "FINANCE", "LIBRARY", "PARENT", "COUNSELOR", "DISCIPLINE_OFFICER", "APPLICANT", "ADMISSIONS_OFFICER", "ADMISSIONS_EVALUATOR", "QUALITY_ASSURANCE_OFFICER", "INSTITUTIONAL_RESEARCHER", "PROGRAM_CHAIR", "LIBRARIAN", "HEALTH_OFFICER", "DORM_MANAGER", "CAREER_COUNSELOR", "STUDENT_AFFAIRS_COORDINATOR", "ATHLETICS_COORDINATOR", "OJT_COORDINATOR", "GRADUATE_STUDIES_DIRECTOR", "THESIS_ADVISOR", "ALUMNI_RELATIONS_OFFICER", "EMPLOYER_PARTNER", "LMS_INTEGRATION_ADMIN", "CE_ADMINISTRATOR", "PRC_LIAISON", "BOARD_REVIEW_COORDINATOR", "ICT_ADMIN", "ICT_SENIOR", "REGISTRAR_DIRECTOR", "DEPARTMENT_REGISTRAR", "DEPARTMENT_ADMIN", "DEPARTMENT_HEAD", "OBSERVER"];

export function roleFromScim(payload: Record<string, unknown>, mapping: unknown): string {
  const groups = (payload.groups as Array<{ value?: string; display?: string }> | undefined) ?? [];
  const roles = (payload.roles as Array<{ value?: string }> | undefined) ?? [];
  const candidate = groups[0]?.value ?? groups[0]?.display ?? roles[0]?.value ?? "";
  const map = (mapping as { roleGroupMap?: Record<string, string>; defaultRole?: string } | null) ?? null;
  const mapped = map?.roleGroupMap?.[candidate];
  if (mapped && VALID_ROLES.includes(mapped)) return mapped;
  if (candidate && VALID_ROLES.includes(candidate.toUpperCase())) return candidate.toUpperCase();
  if (map?.defaultRole && VALID_ROLES.includes(map.defaultRole)) return map.defaultRole;
  return "STUDENT";
}

export async function disableScimUser(userId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { isActive: false, tokenVersion: { increment: 1 } } });
    await tx.roleAssignment.updateMany({ where: { userId, status: "ACTIVE" }, data: { status: "REVOKED", revokedAt: new Date(), revocationReason: "SCIM deactivation" } });
    await tx.userDepartmentScope.updateMany({ where: { userId, isActive: true }, data: { isActive: false } });
  });
}
