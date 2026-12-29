import { NextResponse } from "next/server";
import { runRetention } from "@/lib/retention/engine";
import { authorizeCron } from "@/lib/retention/guard";
import { logger } from "@/lib/log";

/** Daily 03:00 UTC retention sweep (vercel.json). AuditLog exempt from purge. */
export async function GET(request: Request) {
  if (!authorizeCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const summary = await runRetention();
  logger.info("cron retention done", { action: "retention", summary });
  return NextResponse.json({ ok: true, ...summary });
}
