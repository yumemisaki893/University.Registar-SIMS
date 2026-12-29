import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { guardApiRequest, apiJson } from "@/lib/api/guard";
import { logApiRequest } from "@/lib/api/auth";
import { recordInboundFederation } from "@/lib/federation/inbound";

/** POST /api/federation/v1/lrn/verify { lrn } → { valid, exists } — no PII. */
export async function POST(request: Request) {
  const startedAt = Date.now();
  const guard = await guardApiRequest(request, "lrn:verify", startedAt);
  if (!guard.ok) return guard.response;
  const body = await request.json().catch(() => ({}));
  const parsed = z.object({ lrn: z.string() }).safeParse(body);
  const lrn = parsed.success ? parsed.data.lrn.trim() : "";
  const wellFormed = /^\d{12}$/.test(lrn);
  const exists = wellFormed
    ? await prisma.student.findUnique({ where: { lrn }, select: { id: true } }).then((s) => Boolean(s)).catch(() => false)
    : false;
  await recordInboundFederation({ clientId: guard.token.clientId, transactionType: "lrn.verify", subjectReference: lrn, payload: body, actorId: guard.token.userId ?? null });
  await logApiRequest(guard.token.clientDbId, "POST", "/api/federation/v1/lrn/verify", 200, startedAt);
  return apiJson({ valid: wellFormed, exists }, 200, guard.rateLimitPerMin);
}
