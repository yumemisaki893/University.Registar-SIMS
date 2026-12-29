import { NextResponse } from "next/server";
import { authorizeCron } from "@/lib/retention/guard";
import { refreshAllViews } from "@/lib/warehouse/refresh";
import { applyApprovedRevisions } from "@/lib/qa/curriculum-revision";
import { emailScheduledReports } from "@/lib/research/saved-reports";

/** Daily 02:00 UTC warehouse refresh + due curriculum-revision activations. */
export async function GET(request: Request) {
  if (!authorizeCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const refreshed = await refreshAllViews("cron");
  const applied = await applyApprovedRevisions().catch(() => ({ applied: 0 }));
  const emailed = await emailScheduledReports().catch(() => ({ sent: 0 }));
  return NextResponse.json({ ok: true, ...refreshed, revisionsApplied: applied.applied, reportsEmailed: emailed.sent });
}
