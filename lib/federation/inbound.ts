import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit/log";
import { payloadDigest } from "@/lib/federation/outbound";

/** Resolve FederationPartner by our issued ApiClient id (oauthClientId), record inbound tx + audit. */
export async function recordInboundFederation(input: {
  clientId: string;
  transactionType: string;
  subjectReference: string;
  payload: unknown;
  actorId: string | null;
}): Promise<void> {
  const partner = await prisma.federationPartner.findFirst({
    where: { oauthClientId: input.clientId },
    select: { id: true },
  }).catch(() => null);
  const digest = payloadDigest(input.payload);
  if (partner) {
    const tx = await prisma.federationTransaction.create({
      data: {
        partnerId: partner.id, direction: "INBOUND", transactionType: input.transactionType,
        subjectReference: input.subjectReference, requestId: randomUUID(),
        payloadDigest: digest, status: "SUCCESS", completedAt: new Date(), durationMs: 0,
      },
      select: { id: true },
    }).catch(() => null);
    await writeAudit({
      actorId: input.actorId, action: "federation.transaction.received", entityType: "FederationTransaction",
      entityId: tx?.id ?? null, after: { transactionType: input.transactionType, subjectReference: input.subjectReference, clientId: input.clientId },
    }).catch(() => undefined);
  }
}
