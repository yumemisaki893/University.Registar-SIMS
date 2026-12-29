import "dotenv/config";
import { runRetention } from "../lib/retention/engine";

/**
 * Retention sweep: revoke GeneratedIds older than the RetentionPolicy floor
 * (GeneratedId NON_CRITICAL, 730 days) and delete their blobs.
 * Run manually: npm run retention  — or via Vercel Cron → /api/cron/retention.
 */
async function main() {
  const result = await runRetention();
  console.log(`Retention sweep complete: ${JSON.stringify(result.perClass)} exempt=${result.exempt.join(",")}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
