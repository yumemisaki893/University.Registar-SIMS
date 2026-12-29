import { prisma } from "@/lib/prisma";
import { AccessLimitExceededError } from "@/lib/governance/errors";
import { notifyAdmins } from "@/lib/notifications/send";

/** Default per-user access limits (spec §7). Windows in minutes; most days are 24h. */
export const DEFAULT_ACCESS_LIMITS: Record<string, { maxCount: number; windowMinutes: number }> = {
  "student.view": { maxCount: 500, windowMinutes: 1440 },
  "grade.view": { maxCount: 1000, windowMinutes: 1440 },
  "medical.view": { maxCount: 50, windowMinutes: 1440 },
  "financial.view": { maxCount: 200, windowMinutes: 1440 },
  "conduct.view": { maxCount: 100, windowMinutes: 1440 },
  "user.view": { maxCount: 2000, windowMinutes: 1440 },
  "user.list": { maxCount: 2000, windowMinutes: 1440 },
  "footprint.view": { maxCount: 200, windowMinutes: 1440 },
  "role.assign": { maxCount: 50, windowMinutes: 1440 },
  "export.csv": { maxCount: 20, windowMinutes: 1440 },
  "audit.log.view": { maxCount: 500, windowMinutes: 1440 },
};

type LimitRow = { id: string; maxCount: number; windowMinutes: number };

/** Most specific UserAccessLimit wins: userId > role > departmentId > campusId > default. */
export async function resolveAccessLimit(
  actor: { id: string; role: string },
  actionType: string,
  departmentId?: string | null,
  campusId?: string | null,
): Promise<{ limit: LimitRow | null; maxCount: number; windowMinutes: number }> {
  const base = DEFAULT_ACCESS_LIMITS[actionType] ?? { maxCount: Number.MAX_SAFE_INTEGER, windowMinutes: 1440 };
  const rows = await prisma.userAccessLimit.findMany({
    where: {
      actionType, isActive: true,
      OR: [
        { userId: actor.id },
        { role: actor.role },
        ...(departmentId ? [{ departmentId }] : []),
        ...(campusId ? [{ campusId }] : []),
      ],
    },
  }).catch(() => [] as Array<{ id: string; userId: string | null; role: string | null; departmentId: string | null; campusId: string | null; maxCount: number; windowMinutes: number }>);
  const pick = rows.find((r) => r.userId === actor.id)
    ?? rows.find((r) => r.role === actor.role)
    ?? rows.find((r) => departmentId && r.departmentId === departmentId)
    ?? rows.find((r) => campusId && r.campusId === campusId)
    ?? null;
  if (pick) return { limit: pick, maxCount: pick.maxCount, windowMinutes: pick.windowMinutes };
  return { limit: null, maxCount: base.maxCount, windowMinutes: base.windowMinutes };
}

/**
 * Enforce the access limit for a read action. Counts `ReadAccessLog` rows for
 * (actor, actionType) inside the window. On exceed: writes an
 * AccessLimitViolation, notifies admins, throws AccessLimitExceededError.
 * Must be called BEFORE writing the allowed read log for the new read.
 * Self-reads must never call this (exempt per spec §7).
 */
export async function enforceAccessLimit(
  actor: { id: string; role: string },
  actionType: string,
  opts?: { departmentId?: string | null; campusId?: string | null },
): Promise<void> {
  const { limit, maxCount, windowMinutes } = await resolveAccessLimit(actor, actionType, opts?.departmentId, opts?.campusId);
  if (!Number.isFinite(maxCount) || maxCount >= Number.MAX_SAFE_INTEGER) return;
  const since = new Date(Date.now() - windowMinutes * 60000);
  const count = await prisma.readAccessLog.count({
    where: { actorId: actor.id, action: actionType, outcome: "ALLOWED", accessedAt: { gte: since } },
  }).catch(() => 0);
  if (count >= maxCount) {
    const violation = await prisma.accessLimitViolation.create({
      data: { userId: actor.id, actionType, limitId: limit?.id ?? null, countInWindow: count, maxAllowed: maxCount, windowMinutes, blocked: true },
    }).catch(() => null);
    void violation;
    // Phase 16 auto-escalation: ≥3 violations by same actor in 24h → HIGH incident (once, at the 3rd).
    try {
      const recent = await prisma.accessLimitViolation.count({
        where: { userId: actor.id, attemptedAt: { gte: new Date(Date.now() - 24 * 3600000) } },
      });
      if (recent === 3) {
        const { createIncidentInternal } = await import("@/lib/security/incidents");
        await createIncidentInternal({
          category: "UNAUTHORIZED_ACCESS",
          severity: "HIGH",
          description: `Repeated access-limit violations by ${actor.role} user ${actor.id} (3 within 24h; latest: ${actionType}).`,
          detectedBy: "system",
          openedById: actor.id,
          affectedUserId: actor.id,
        });
      }
    } catch { /* escalation is best-effort; the block above already applied */ }
    await notifyAdmins({
      type: "governance.accesslimit.violation",
      title: "Access limit exceeded",
      body: `${actor.role} user ${actor.id} hit the ${actionType} limit (${count}/${maxCount} per ${windowMinutes}m).`,
      linkUrl: "/ict/access-violations",
    }).catch(() => undefined);
    void violation;
    throw new AccessLimitExceededError(actionType, maxCount, windowMinutes);
  }
}

/** Remaining quota + usage for UI warnings (soft warning at 90%). */
export async function accessLimitUsage(actor: { id: string; role: string }, actionType: string): Promise<{ used: number; max: number; windowMinutes: number; pct: number }> {
  const { maxCount, windowMinutes } = await resolveAccessLimit(actor, actionType);
  const since = new Date(Date.now() - windowMinutes * 60000);
  const used = await prisma.readAccessLog.count({
    where: { actorId: actor.id, action: actionType, outcome: "ALLOWED", accessedAt: { gte: since } },
  }).catch(() => 0);
  return { used, max: maxCount, windowMinutes, pct: maxCount ? Math.round((used / maxCount) * 100) : 0 };
}
