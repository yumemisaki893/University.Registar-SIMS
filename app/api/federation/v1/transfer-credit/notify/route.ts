import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { guardApiRequest, apiJson } from "@/lib/api/guard";
import { logApiRequest } from "@/lib/api/auth";
import { recordInboundFederation } from "@/lib/federation/inbound";

/** POST /api/federation/v1/transfer-credit/notify { studentNumber?, lrn?, credits } — records the inbound notification for reconciliation. */
export async function POST(request: Request) {
  const startedAt = Date.now();
  const guard = await guardApiRequest(request, "transfer:verify", startedAt);
  if (!guard.ok) return guard.response;
  const body = await request.json().catch(() => ({}));
  const parsed = z.object({
    studentNumber: z.string().optional(),
    lrn: z.string().optional(),
    credits: z.array(z.object({ subjectCode: z.string().min(1), units: z.coerce.number().min(0), grade: z.string().optional() }).passthrough()).default([]),
  }).safeParse(body);
  if (!parsed.success) {
    return apiJson({ error: "validation_error", message: parsed.error.issues[0]?.message ?? "Invalid payload." }, 422, guard.rateLimitPerMin);
  }
  const subjectRef = parsed.data.studentNumber ?? parsed.data.lrn ?? "unknown";
  const local = parsed.data.studentNumber
    ? await prisma.student.findUnique({ where: { studentId: parsed.data.studentNumber }, select: { id: true, studentId: true } }).catch(() => null)
    : parsed.data.lrn
      ? await prisma.student.findUnique({ where: { lrn: parsed.data.lrn }, select: { id: true, studentId: true } }).catch(() => null)
      : null;
  await recordInboundFederation({
    clientId: guard.token.clientId, transactionType: "transfer-credit.notify",
    subjectReference: subjectRef, payload: body, actorId: guard.token.userId ?? null,
  });
  await logApiRequest(guard.token.clientDbId, "POST", "/api/federation/v1/transfer-credit/notify", 200, startedAt);
  return apiJson({
    recorded: true,
    matchedLocalStudent: local ? local.studentId : null,
    creditsNotified: parsed.data.credits.length,
    note: local ? "Matched to a local student; create TransferCredit rows from the registrar queue to finalize." : "No local match yet — recorded for reconciliation.",
  }, 200, guard.rateLimitPerMin);
}
