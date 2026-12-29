import { del, list } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { logger } from "@/lib/log";

/**
 * Orphan Blob GC: deletes blobs under managed prefixes (ids/, templates/, dsar/)
 * that no DB row references. Dry-run unless BLOB_GC_DRY_RUN=false. Batch of 100.
 * Each real deletion is audited (`blob.gc`).
 */
export async function runBlobGc(): Promise<{
  scanned: number;
  orphans: number;
  deleted: number;
  dryRun: boolean;
  error?: string;
}> {
  const dryRun = process.env.BLOB_GC_DRY_RUN !== "false";
  const urls = new Set<string>();
  const add = (u: string | null | undefined) => {
    if (!u) return;
    try {
      urls.add(decodeURIComponent(new URL(u).pathname).replace(/^\//, ""));
    } catch {
      urls.add(u);
    }
  };
  const [generated, templates, students, photos] = await Promise.all([
    prisma.generatedId.findMany({ select: { frontPngBlobUrl: true, backPngBlobUrl: true, snapshotBlobUrl: true } }),
    prisma.idTemplate.findMany({ select: { psdBlobUrl: true, previewThumbUrl: true } }),
    prisma.student.findMany({ where: { photoUrl: { not: null } }, select: { photoUrl: true } }),
    prisma.studentPhoto.findMany({ select: { blobUrl: true } }),
  ]);
  for (const g of generated) { add(g.frontPngBlobUrl); add(g.backPngBlobUrl); add(g.snapshotBlobUrl); }
  for (const t of templates) { add(t.psdBlobUrl); add(t.previewThumbUrl); }
  for (const s of students) add(s.photoUrl);
  for (const p of photos) add(p.blobUrl);

  let scanned = 0;
  let orphans = 0;
  let deleted = 0;
  try {
    for (const prefix of ["ids/", "templates/", "dsar/"]) {
      let cursor: string | undefined;
      let seenInPrefix = 0;
      do {
        const page = await list({ prefix, cursor, limit: 100 });
        for (const blob of page.blobs) {
          if (seenInPrefix >= 100) break;
          seenInPrefix += 1;
          scanned += 1;
          if (urls.has(blob.pathname)) continue;
          orphans += 1;
          if (dryRun) continue;
          await del(blob.url).catch(() => undefined);
          deleted += 1;
          await writeAudit({
            actorId: null,
            action: "blob.gc",
            entityType: "Blob",
            entityId: blob.pathname,
            after: { actorKind: "system", deleted: true, size: blob.size },
          }).catch(() => undefined);
        }
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor && seenInPrefix < 100);
    }
  } catch (err) {
    logger.warn("blob gc failed", { action: "blob.gc", error: String(err) });
    return { scanned, orphans, deleted, dryRun, error: err instanceof Error ? err.message : String(err) };
  }
  return { scanned, orphans, deleted, dryRun };
}
