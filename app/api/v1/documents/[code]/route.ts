import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { guardApiRequest, apiJson } from "@/lib/api/guard";
import { logApiRequest } from "@/lib/api/auth";
import { verifyDocumentPublic } from "@/lib/verify/doc";
import { getSignatureForDocument } from "@/lib/signatures/verify";

/** GET /api/v1/documents/:verificationCode → { kind, issuedAt, revoked, signatureValid, recipientMasked } */
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const startedAt = Date.now();
  const { code } = await params;
  const guard = await guardApiRequest(request, "document:verify", startedAt);
  if (!guard.ok) return guard.response;
  const doc = await prisma.generatedDocument.findUnique({
    where: { verificationCode: code },
    select: { id: true, kind: true, issuedAt: true, revokedAt: true },
  });
  if (!doc) {
    await logApiRequest(guard.token.clientDbId, "GET", `/api/v1/documents/${code}`, 404, startedAt);
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  const masked = await verifyDocumentPublic(code);
  const signature = await getSignatureForDocument(doc.id).catch(() => null);
  await logApiRequest(guard.token.clientDbId, "GET", `/api/v1/documents/${code}`, 200, startedAt);
  return apiJson(
    {
      kind: doc.kind,
      issuedAt: doc.issuedAt.toISOString(),
      revoked: Boolean(doc.revokedAt),
      signatureValid: signature?.valid ?? false,
      recipientMasked: masked.recipientMasked ?? null,
    },
    200,
    guard.rateLimitPerMin,
  );
}
