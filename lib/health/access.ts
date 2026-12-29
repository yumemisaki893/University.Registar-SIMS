import "server-only";
import { prisma } from "@/lib/prisma";
import { ForbiddenError } from "@/lib/auth/errors";
import { requireUser } from "@/lib/auth/guards";
import { writeAudit } from "@/lib/audit/log";
import type { CurrentUser } from "@/lib/auth/session";

/**
 * Health confidentiality gate (Phase 12, spec §4).
 * Full medical records: HEALTH_OFFICER, ADMIN (audited view), or the student
 * themselves. Registrar and all other roles: ForbiddenError.
 * Sealed records: nobody reads without a completed dual-confirmation unseal
 * (see seal/unseal actions) — even Admin is blocked while sealed.
 */
export async function assertHealthAccess(actor: CurrentUser, studentId: string): Promise<void> {
  if (actor.role === "HEALTH_OFFICER" || actor.role === "ADMIN") return;
  if (actor.role === "STUDENT") {
    const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
    if (me?.linkedStudentId === studentId) return;
  }
  throw new ForbiddenError("Health records are confidential. Access restricted to the health office, Admin, or the student.");
}

/** Immunization/referral-status-only access (Admin/Registrar may see status, not notes). */
export async function assertHealthStatusAccess(actor: CurrentUser, studentId: string): Promise<void> {
  if (["HEALTH_OFFICER", "ADMIN", "REGISTRAR"].includes(actor.role)) return;
  await assertHealthAccess(actor, studentId);
}

export async function assertRecordNotSealed(studentId: string): Promise<void> {
  const record = await prisma.healthRecord.findUnique({ where: { studentId }, select: { isSealed: true } }).catch(() => null);
  if (record?.isSealed) {
    throw new ForbiddenError("Health record is sealed. Dual-confirmation unseal (Admin + Health Officer) is required.");
  }
}

/** Audited view for non-officer readers (Admin). Never logs medical values. */
export async function auditHealthView(actor: CurrentUser, studentId: string): Promise<void> {
  if (actor.role === "HEALTH_OFFICER" || actor.role === "STUDENT") return;
  await writeAudit({
    actorId: actor.id, action: "health.record.view", entityType: "HealthRecord", entityId: studentId,
    after: { actorKind: "STAFF_VIEW" },
  }).catch(() => undefined);
}

export async function requireHealthAccess(studentId: string): Promise<CurrentUser> {
  const actor = await requireUser();
  await assertHealthAccess(actor, studentId);
  await assertRecordNotSealed(studentId);
  await auditHealthView(actor, studentId);
  return actor;
}
