import { z } from "zod";
import { guardApiRequest, apiJson } from "@/lib/api/guard";
import { logApiRequest } from "@/lib/api/auth";
import { recordInboundFederation } from "@/lib/federation/inbound";
import { verifyCredentialById, type VerifyResult } from "@/lib/credentials/issuance";

/** POST /api/federation/v1/credential/verify { credentialId } → { valid, status, subjectMasked, issuer, achievement }. */
export async function POST(request: Request) {
  const startedAt = Date.now();
  const guard = await guardApiRequest(request, "document:verify", startedAt);
  if (!guard.ok) return guard.response;
  const body = await request.json().catch(() => ({}));
  const parsed = z.object({ credentialId: z.string().min(1) }).safeParse(body);
  const credentialId = parsed.success ? parsed.data.credentialId : "";
  const result: VerifyResult = credentialId
    ? await verifyCredentialById(credentialId).catch(() => ({ valid: false, reason: "lookup_failed" }))
    : { valid: false, reason: "missing_credential_id" };
  await recordInboundFederation({ clientId: guard.token.clientId, transactionType: "credential.verify", subjectReference: credentialId, payload: body, actorId: guard.token.userId ?? null });
  await logApiRequest(guard.token.clientDbId, "POST", "/api/federation/v1/credential/verify", 200, startedAt);
  const subjectMasked = result.subject ? `${result.subject.split(" ")[0]?.[0] ?? ""}. ${result.subject.split(" ").slice(-1)[0]?.[0] ?? ""}.` : null;
  return apiJson({
    valid: result.valid,
    status: result.valid ? "valid" : (result.reason ?? "invalid"),
    subjectMasked,
    issuer: result.issuer ?? null,
    achievement: result.achievement ?? null,
  }, 200, guard.rateLimitPerMin);
}
