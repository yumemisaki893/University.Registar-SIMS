import { del } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { notifyAdmins } from "@/lib/notifications/send";
import { logger } from "@/lib/log";

/**
 * Retention engine (Phase 5). Policies come from RetentionPolicy rows:
 *  - permanentArchive=true  → archive (archived=true), never delete.
 *  - permanentArchive=false → purge (hard delete) ONLY when unreferenced;
 *    referenced records are flagged `retentionBlocked` and skipped (audited).
 * EXEMPTION: AuditLog is NEVER purged (or archived) regardless of policy —
 * it is the compliance trail itself. GeneratedId purge = revoke + blob delete
 * (rows retained for the audit trail, snapshots intact).
 */

export type ClassSummary = { archived: number; purged: number; blocked: number; revoked: number };
export type RetentionSummary = {
  generatedAt: string;
  perClass: Record<string, ClassSummary>;
  exempt: string[];
};

function cutoffFor(policy: { minimumRetentionYears: number | null; retentionDays: number }, now: Date): Date {
  const years = policy.minimumRetentionYears ?? Math.floor(policy.retentionDays / 365) ?? 10;
  const d = new Date(now);
  d.setFullYear(d.getFullYear() - (years || 10));
  return d;
}

const systemAudit = (input: {
  action: "retention.archive" | "retention.purge";
  entityType: string;
  entityId: string;
  before?: unknown;
  after: unknown;
  tx?: Parameters<typeof writeAudit>[0]["tx"];
}) =>
  writeAudit({
    actorId: null, // FK: there is no 'system' user — actorKind recorded in metadata instead.
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    before: input.before,
    after: { actorKind: "system", ...(input.after as Record<string, unknown>) },
    ...(input.tx ? { tx: input.tx } : {}),
  });

export async function runRetention(now = new Date()): Promise<RetentionSummary> {
  const policies = await prisma.retentionPolicy.findMany({ where: { enabled: true } });
  const summary: RetentionSummary = { generatedAt: now.toISOString(), perClass: {}, exempt: [] };

  for (const policy of policies) {
    const key = `${policy.entityType} (${policy.recordClass ?? "?"})`;
    const bucket: ClassSummary = { archived: 0, purged: 0, blocked: 0, revoked: 0 };
    summary.perClass[key] = bucket;
    const cutoff = cutoffFor(policy, now);

    if (policy.entityType === "AuditLog") {
      summary.exempt.push("AuditLog");
      continue; // never purged, never archived
    }

    if (policy.entityType === "Student") {
      const rows = await prisma.student.findMany({
        where: { createdAt: { lt: cutoff } },
        select: { id: true, studentId: true, archived: true, retentionBlocked: true },
      });
      for (const s of rows) {
        if (policy.permanentArchive) {
          if (s.archived) continue;
          await prisma.$transaction(async (tx) => {
            await tx.student.update({ where: { id: s.id }, data: { archived: true } });
            await systemAudit({ action: "retention.archive", entityType: "Student", entityId: s.id, after: { archived: true, studentId: s.studentId }, tx });
          });
          bucket.archived += 1;
        } else {
          const [enrollments, generated, audits] = await Promise.all([
            prisma.enrollment.count({ where: { studentId: s.id } }),
            prisma.generatedId.count({ where: { studentId: s.id } }),
            prisma.auditLog.count({ where: { entityId: s.id } }),
          ]);
          if (enrollments + generated + audits > 0) {
            if (!s.retentionBlocked) {
              await prisma.student.update({ where: { id: s.id }, data: { retentionBlocked: true } });
              await notifyAdmins({
                type: "retention.blocked",
                title: "Retention purge blocked",
                body: `Student ${s.studentId} could not be purged: ${enrollments} enrollments, ${generated} generated IDs, ${audits} audit rows reference it.`,
                linkUrl: `/students/${s.id}`,
              }).catch(() => undefined);
            }
            bucket.blocked += 1;
            continue;
          }
          const before = await prisma.student.findUnique({ where: { id: s.id } });
          await prisma.$transaction(async (tx) => {
            await systemAudit({ action: "retention.purge", entityType: "Student", entityId: s.id, before, after: { purged: true }, tx });
            await tx.student.delete({ where: { id: s.id } });
          });
          bucket.purged += 1;
        }
      }
    }

    if (policy.entityType === "Enrollment") {
      const rows = await prisma.enrollment.findMany({
        where: { createdAt: { lt: cutoff } },
        select: { id: true, archived: true, retentionBlocked: true },
      });
      for (const e of rows) {
        if (policy.permanentArchive) {
          if (e.archived) continue;
          await prisma.$transaction(async (tx) => {
            await tx.enrollment.update({ where: { id: e.id }, data: { archived: true } });
            await systemAudit({ action: "retention.archive", entityType: "Enrollment", entityId: e.id, after: { archived: true }, tx });
          });
          bucket.archived += 1;
        } else {
          const audits = await prisma.auditLog.count({ where: { entityId: e.id } });
          if (audits > 0) {
            if (!e.retentionBlocked) await prisma.enrollment.update({ where: { id: e.id }, data: { retentionBlocked: true } });
            bucket.blocked += 1;
            continue;
          }
          const before = await prisma.enrollment.findUnique({ where: { id: e.id } });
          await prisma.$transaction(async (tx) => {
            await systemAudit({ action: "retention.purge", entityType: "Enrollment", entityId: e.id, before, after: { purged: true }, tx });
            await tx.enrollment.delete({ where: { id: e.id } });
          });
          bucket.purged += 1;
        }
      }
    }

    if (policy.entityType === "Transcript") {
      // No separate Transcript table: TRANSCRIPT_DIPLOMA students are the transcript records.
      const rows = await prisma.student.findMany({
        where: { retentionClass: "TRANSCRIPT_DIPLOMA", createdAt: { lt: cutoff }, archived: false },
        select: { id: true, studentId: true },
      });
      for (const s of rows) {
        await prisma.$transaction(async (tx) => {
          await tx.student.update({ where: { id: s.id }, data: { archived: true } });
          await systemAudit({ action: "retention.archive", entityType: "Student", entityId: s.id, after: { archived: true, via: "Transcript", studentId: s.studentId }, tx });
        });
        bucket.archived += 1;
      }
    }

    if (policy.entityType === "GeneratedId") {
      const rows = await prisma.generatedId.findMany({
        where: { revokedAt: null, createdAt: { lt: cutoff } },
        select: { id: true, frontPngBlobUrl: true, backPngBlobUrl: true, snapshotBlobUrl: true },
      });
      for (const g of rows) {
        await prisma.$transaction(async (tx) => {
          await tx.generatedId.update({ where: { id: g.id }, data: { revokedAt: now } });
          await systemAudit({ action: "retention.purge", entityType: "GeneratedId", entityId: g.id, after: { revoked: true, blobsDeleted: true, actorKind: "system" }, tx });
        });
        for (const url of [g.frontPngBlobUrl, g.backPngBlobUrl, g.snapshotBlobUrl]) {
          if (url) await del(url).catch(() => undefined);
        }
        bucket.revoked += 1;
        bucket.purged += 1;
      }
    }
  }

  logger.info("retention sweep complete", { action: "retention", summary });
  return summary;
}
