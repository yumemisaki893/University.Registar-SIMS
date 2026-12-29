import "dotenv/config";
import { list } from "@vercel/blob";

/**
 * Backup verification (manual/CI): asserts
 *  1. Neon PITR window is at least 7 days — checked via the Neon API when
 *     NEON_API_KEY + NEON_PROJECT_ID are set; otherwise prints guidance and
 *     verifies connectivity + latest migration instead. [MANUAL: Neon console
 *     → Project → Settings → Point-in-time recovery ≥ 7 days]
 *  2. Blob store responds to list (versioning is a store setting —
 *     [MANUAL: Vercel console → Storage → Blob → enable versioning]).
 * Exit code 1 only on hard failures (DB unreachable / Blob unreachable).
 */
async function main() {
  let failures = 0;

  // DB connectivity + latest migration as a weak backup-age signal.
  try {
    const { PrismaPg } = await import("@prisma/adapter-pg");
    const { PrismaClient } = await import("../generated/prisma/client");
    const prisma = new PrismaClient({ adapter: new PrismaPg(process.env.DATABASE_URL ?? "") });
    const migrations = await prisma.$queryRaw<{ migration_name: string; finished_at: Date | null }[]>`
      SELECT migration_name, finished_at FROM _prisma_migrations ORDER BY finished_at DESC LIMIT 1`;
    console.log(`DB reachable. Latest migration: ${migrations[0]?.migration_name} @ ${migrations[0]?.finished_at?.toISOString()}`);
    await prisma.$disconnect();
  } catch (err) {
    failures += 1;
    console.error("DB check FAILED:", err instanceof Error ? err.message : err);
  }

  // Neon PITR window via API (only when credentials are provided).
  const neonKey = process.env.NEON_API_KEY;
  const neonProject = process.env.NEON_PROJECT_ID;
  if (neonKey && neonProject) {
    try {
      const res = await fetch(`https://console.neon.tech/api/v2/projects/${neonProject}`, {
        headers: { Authorization: `Bearer ${neonKey}` },
      });
      if (!res.ok) throw new Error(`Neon API ${res.status}`);
      const data = (await res.json()) as { project?: { history_retention_seconds?: number } };
      const seconds = data.project?.history_retention_seconds ?? 0;
      const days = seconds / 86400;
      console.log(`Neon PITR retention: ${days.toFixed(1)} days`);
      if (days < 7) {
        failures += 1;
        console.error("FAIL: PITR window < 7 days. Fix: Neon console → Project settings → Point-in-time recovery → set ≥ 7 days.");
      }
    } catch (err) {
      failures += 1;
      console.error("Neon PITR check FAILED:", err instanceof Error ? err.message : err);
    }
  } else {
    console.log("NEON_API_KEY/NEON_PROJECT_ID not set — skipping PITR assert. [MANUAL] Verify in Neon console: PITR ≥ 7 days.");
  }

  // Blob store reachable + versioning reminder.
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      const page = await list({ limit: 1 });
      console.log(`Blob store reachable (${page.blobs.length} sample blob(s)). [MANUAL] Confirm versioning is enabled in Vercel → Storage → Blob store settings.`);
    } catch (err) {
      failures += 1;
      console.error("Blob check FAILED:", err instanceof Error ? err.message : err);
    }
  } else {
    console.log("BLOB_READ_WRITE_TOKEN not set — skipping Blob check.");
  }

  if (failures > 0) {
    console.error(`verify-backups: ${failures} failure(s). See remediation notes above.`);
    process.exit(1);
  }
  console.log("verify-backups: OK (with manual confirmations noted).");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
