import { NextResponse } from "next/server";
import { authorizeCron } from "@/lib/retention/guard";
import { runHardwareHealthSweep } from "@/lib/hardware/actions";

/** Daily 06:00 UTC hardware health sweep. */
export async function GET(request: Request) {
  if (!authorizeCron(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const result = await runHardwareHealthSweep().catch(() => ({ checked: 0, unhealthy: 0 }));
  return NextResponse.json({ ok: true, ...result });
}
