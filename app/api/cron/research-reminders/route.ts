import { NextResponse } from "next/server";
import { authorizeCron } from "@/lib/retention/guard";
import { runGrantReminderSweep } from "@/lib/research/grants";
import { runIrbSweep } from "@/lib/research/irb";
import { runIpReminderSweep } from "@/lib/research/ip";
import { runKnowledgeReviewSweep } from "@/lib/knowledge/articles";
import { expireStaleRequests } from "@/lib/signatures/multi";

/** Daily research reminders sweep: grant reports/ends, IRB expiry, IP renewals, knowledge reviews, multisig expiry. */
export async function GET(request: Request) {
  if (!authorizeCron(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const [grants, irb, ip, knowledge, multisig] = await Promise.all([
    runGrantReminderSweep().catch(() => ({ notified: 0 })),
    runIrbSweep().catch(() => ({ expired: 0, reminded: 0 })),
    runIpReminderSweep().catch(() => ({ notified: 0 })),
    runKnowledgeReviewSweep().catch(() => ({ notified: 0 })),
    expireStaleRequests().catch(() => ({ expired: 0 })),
  ]);
  return NextResponse.json({ ok: true, grants, irb, ip, knowledge, multisig });
}
