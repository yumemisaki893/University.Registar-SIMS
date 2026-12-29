import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { guardApiRequest, apiJson } from "@/lib/api/guard";
import { logApiRequest } from "@/lib/api/auth";
import { writeAudit } from "@/lib/audit/log";

/** POST /api/v1/webhooks/register { url, secret? } — registers/updates the client's webhook endpoint. */
export async function POST(request: Request) {
  const startedAt = Date.now();
  const guard = await guardApiRequest(request, "document:verify", startedAt);
  if (!guard.ok) return guard.response;
  const body = await request.json().catch(() => ({}));
  const parsed = z.object({ url: z.string().url(), secret: z.string().optional() }).safeParse(body);
  if (!parsed.success) {
    await logApiRequest(guard.token.clientDbId, "POST", "/api/v1/webhooks/register", 400, startedAt);
    return NextResponse.json({ error: "url required" }, { status: 400 });
  }
  await prisma.apiClient.update({
    where: { id: guard.token.clientDbId },
    data: { webhookUrl: parsed.data.url, ...(parsed.data.secret ? { webhookSecret: parsed.data.secret } : {}) },
  });
  await writeAudit({
    actorId: null,
    action: "api.client.rotate",
    entityType: "ApiClient",
    entityId: guard.token.clientDbId,
    after: { actorKind: "api", webhookUrl: parsed.data.url },
  }).catch(() => undefined);
  await logApiRequest(guard.token.clientDbId, "POST", "/api/v1/webhooks/register", 200, startedAt);
  return apiJson({ registered: true, url: parsed.data.url }, 200, guard.rateLimitPerMin);
}
