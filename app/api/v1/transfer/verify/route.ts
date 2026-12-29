import { NextResponse } from "next/server";
import { z } from "zod";
import { guardApiRequest, apiJson } from "@/lib/api/guard";
import { logApiRequest } from "@/lib/api/auth";
import { verifyDocumentPublic } from "@/lib/verify/doc";

/** POST /api/v1/transfer/verify { verificationCode } → masked document payload (same allowlist as /verify-doc). */
export async function POST(request: Request) {
  const startedAt = Date.now();
  const guard = await guardApiRequest(request, "transfer:verify", startedAt);
  if (!guard.ok) return guard.response;
  const body = await request.json().catch(() => ({}));
  const parsed = z.object({ verificationCode: z.string().min(1) }).safeParse(body);
  if (!parsed.success) {
    await logApiRequest(guard.token.clientDbId, "POST", "/api/v1/transfer/verify", 400, startedAt);
    return NextResponse.json({ error: "verificationCode required" }, { status: 400 });
  }
  const result = await verifyDocumentPublic(parsed.data.verificationCode);
  await logApiRequest(guard.token.clientDbId, "POST", "/api/v1/transfer/verify", 200, startedAt);
  return apiJson(result, 200, guard.rateLimitPerMin);
}
