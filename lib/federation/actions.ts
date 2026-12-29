"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { federationPartnerSchema, transferAgreementSchema } from "@/lib/enterprise/schemas";
import { encryptSecret } from "@/lib/enterprise/crypto";
import { lookupStudentAtPartner, notifyTransferCredit, verifyCredentialWithPartner, verifyLrnWithDepEd } from "@/lib/federation/outbound";
import { revalidateTag } from "next/cache";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err && typeof err === "object" && "code" in err && "status" in err) {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  return toActionError(err);
}

function coded(code: string, status: number, message: string): Error {
  const e = new Error(message);
  Object.assign(e, { code, status });
  return e;
}

const FED_ROLES = ["ICT_ADMIN", "ADMIN"] as const;

export async function createFederationPartner(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = federationPartnerSchema.parse(input);
    const secret = z.object({ oauthClientSecret: z.string().optional(), callbackSecret: z.string().optional() }).parse(input as object);
    const row = await withAudit(
      { action: "federation.partner.create", entityType: "FederationPartner", roles: [...FED_ROLES] },
      async (tx) => {
        const clash = await tx.federationPartner.findUnique({ where: { code: data.code }, select: { id: true } }).catch(() => null);
        if (clash) throw coded("CODE_EXISTS", 409, `Partner code ${data.code} already exists.`);
        const created = await tx.federationPartner.create({
          data: {
            code: data.code, name: data.name, kind: data.kind, institutionName: data.institutionName,
            campusId: data.campusId ?? null, trustLevel: data.trustLevel,
            verificationUrl: data.verificationUrl ?? null, oauthClientId: data.oauthClientId ?? null,
            oauthClientSecretEncrypted: secret.oauthClientSecret ? encryptSecret(secret.oauthClientSecret) : null,
            callbackSecretEncrypted: secret.callbackSecret ? encryptSecret(secret.callbackSecret) : null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("federation-report", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateFederationPartner(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = federationPartnerSchema.partial().parse(input);
    const secret = z.object({ oauthClientSecret: z.string().optional(), callbackSecret: z.string().optional() }).parse(input as object);
    const row = await withAudit(
      { action: "federation.partner.update", entityType: "FederationPartner", roles: [...FED_ROLES] },
      async (tx) => {
        const updated = await tx.federationPartner.update({
          where: { id },
          data: {
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.trustLevel !== undefined ? { trustLevel: data.trustLevel } : {}),
            ...(data.verificationUrl !== undefined ? { verificationUrl: data.verificationUrl } : {}),
            ...(data.oauthClientId !== undefined ? { oauthClientId: data.oauthClientId } : {}),
            ...(secret.oauthClientSecret ? { oauthClientSecretEncrypted: encryptSecret(secret.oauthClientSecret) } : {}),
            ...(secret.callbackSecret ? { callbackSecretEncrypted: encryptSecret(secret.callbackSecret) } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function createTransferAgreement(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = transferAgreementSchema.parse(input);
    const row = await withAudit(
      { action: "federation.transfer.agreement.create", entityType: "TransferAgreement", roles: [...FED_ROLES] },
      async (tx, actor) => {
        await tx.federationPartner.findUniqueOrThrow({ where: { id: data.partnerId } });
        const created = await tx.transferAgreement.create({
          data: {
            partnerId: data.partnerId, programCode: data.programCode, partnerProgramCode: data.partnerProgramCode,
            creditEquivalencyJson: data.creditEquivalencyJson as never,
            effectiveFrom: data.effectiveFrom, effectiveUntil: data.effectiveUntil ?? null,
            createdById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function verifyLrnAction(lrn: string): Promise<ActionResult<{ valid: boolean; exists: boolean; configured: boolean; status: string }>> {
  try {
    await requireRole(...FED_ROLES);
    const parsed = z.object({ lrn: z.string().trim().regex(/^\d{12}$/, "LRN must be 12 digits.") }).parse({ lrn });
    const r = await verifyLrnWithDepEd(parsed.lrn);
    return { ok: true, data: { valid: r.valid, exists: r.exists, configured: r.configured, status: r.status } };
  } catch (err) { return fail(err); }
}

export async function verifyCredentialWithPartnerAction(credentialId: string, partnerCode: string) {
  try {
    await requireRole(...FED_ROLES);
    const r = await verifyCredentialWithPartner(credentialId, partnerCode);
    return { ok: true as const, data: { ok: r.ok, status: r.status, configured: r.configured, data: r.data ?? null, error: r.error ?? null } };
  } catch (err) { return fail(err); }
}

export async function notifyTransferCreditAction(partnerCode: string, studentId: string, credits: unknown) {
  try {
    await requireRole(...FED_ROLES);
    const r = await notifyTransferCredit(partnerCode, studentId, credits);
    return { ok: true as const, data: { ok: r.ok, status: r.status, configured: r.configured } };
  } catch (err) { return fail(err); }
}

export async function lookupStudentAtPartnerAction(partnerCode: string, studentNumber: string) {
  try {
    await requireRole(...FED_ROLES);
    const r = await lookupStudentAtPartner(partnerCode, studentNumber);
    return { ok: true as const, data: { ok: r.ok, status: r.status, configured: r.configured, data: r.data ?? null } };
  } catch (err) { return fail(err); }
}
