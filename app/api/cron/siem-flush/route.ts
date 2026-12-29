import { NextResponse } from "next/server";
import { authorizeCron } from "@/lib/retention/guard";
import { drainSiemQueue } from "@/lib/siem/forwarder";

/** SIEM drain (schedule every 5 minutes in production cron config). */
export async function GET(request: Request) {
  if (!authorizeCron(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const result = await drainSiemQueue(1000).catch(() => ({ forwarded: 0, failed: 0, configs: 0 }));
  return NextResponse.json({ ok: true, ...result });
}
