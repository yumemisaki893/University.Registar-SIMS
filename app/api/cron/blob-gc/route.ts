import { NextResponse } from "next/server";
import { runBlobGc } from "@/lib/retention/blobGc";
import { authorizeCron } from "@/lib/retention/guard";

/** Weekly Sunday 04:00 UTC orphan-blob GC (dry-run unless BLOB_GC_DRY_RUN=false). */
export async function GET(request: Request) {
  if (!authorizeCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await runBlobGc();
  return NextResponse.json({ ok: !result.error, ...result });
}
