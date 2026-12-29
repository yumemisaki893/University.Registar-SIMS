import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { storeFile } from "@/lib/admissions/storage";

/** Open Badges 3.0 representation (same VC, badge-class view). Public. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const record = await prisma.issuedCredential.findUnique({
    where: { credentialId: id },
    include: { credentialDefinition: true },
  }).catch(() => null);
  if (!record) return NextResponse.json({ error: "not_found" }, { status: 404 });
  let vc: Record<string, unknown> | null = null;
  try {
    const res = await fetch(record.credentialBlobUrl).catch(() => null);
    if (res?.ok) vc = await res.json() as Record<string, unknown>;
  } catch { vc = null; }
  const badge = {
    "@context": ["https://www.w3.org/ns/credentials/v2", "https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json"],
    id: record.achievementId ?? record.verificationUrl,
    type: ["VerifiableCredential", "OpenBadgeCredential"],
    issuer: vc?.issuer ?? record.credentialDefinition.issuerName,
    issuanceDate: record.issuanceDate.toISOString(),
    ...(record.expirationDate ? { expirationDate: record.expirationDate.toISOString() } : {}),
    credentialSubject: (vc?.credentialSubject as Record<string, unknown> | undefined) ?? record.credentialSubjectJson,
    achievement: (vc?.achievement as Record<string, unknown> | undefined) ?? { name: record.credentialDefinition.name, description: record.credentialDefinition.description },
    ...(vc?.proof ? { proof: vc.proof } : {}),
    status: record.revokedAt ? "revoked" : "valid",
  };
  void storeFile;
  return NextResponse.json(badge, { headers: { "cache-control": "public, max-age=60" } });
}
