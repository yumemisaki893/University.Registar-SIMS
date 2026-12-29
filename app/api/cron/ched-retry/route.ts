import { NextResponse } from "next/server";
import { authorizeCron } from "@/lib/retention/guard";
import { retryFailedSubmissions } from "@/lib/ched/submit";

/** Daily 04:00 UTC CHED retry sweep. */
export async function GET(request: Request) {
  if (!authorizeCron(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const result = await retryFailedSubmissions().catch(() => ({ retried: 0, accepted: 0 }));
  return NextResponse.json({ ok: true, ...result });
}
