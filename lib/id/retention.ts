// No `server-only` import: this module is also invoked from scripts/retention.ts via tsx.
import { del } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";

/**
 * GeneratedId retention (RetentionPolicy: GeneratedId = NON_CRITICAL, 730 days).
 * Older than the retention floor: revoke the ID and delete its blobs.
 * Audit metadata (mapping/student snapshots) is RETAINED — revocation only sets
 * revokedAt, so the privacy trail survives blob deletion (this also satisfies
 * the ACADEMIC_CRITICAL "revoke but retain metadata" behavior).
 * Invoked by scripts/retention.ts and the /api/cron/retention route (Vercel Cron).
 */
export async function runGeneratedIdRetention(now = new Date()): Promise<{ revoked: number; blobsDeleted: number }> {
  const policy = await prisma.retentionPolicy.findUnique({ where: { entityType: "GeneratedId" } });
  const days = policy?.retentionDays ?? 730;
  const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const stale = await prisma.generatedId.findMany({
    where: { revokedAt: null, createdAt: { lt: cutoff } },
    select: { id: true, frontPngBlobUrl: true, backPngBlobUrl: true, snapshotBlobUrl: true },
  });

  let blobsDeleted = 0;
  for (const row of stale) {
    await prisma.$transaction(async (tx) => {
      await tx.generatedId.update({ where: { id: row.id }, data: { revokedAt: now } });
      await writeAudit({
        actorId: null,
        action: "id.revoke",
        entityType: "GeneratedId",
        entityId: row.id,
        before: { revokedAt: null },
        after: { revokedAt: now.toISOString(), reason: "retention", retentionDays: days },
        tx,
      });
    });
    for (const url of [row.frontPngBlobUrl, row.backPngBlobUrl, row.snapshotBlobUrl]) {
      if (!url) continue;
      try {
        await del(url);
        blobsDeleted += 1;
      } catch {
        /* token missing/orphan — metadata still revoked */
      }
    }
  }
  return { revoked: stale.length, blobsDeleted };
}
