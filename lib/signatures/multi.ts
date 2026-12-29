"use server";

import { createHash, createPublicKey, verify as cryptoVerify, sign as cryptoSign } from "node:crypto";
import { z } from "zod";
import { PDFDocument } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { fetchPdfBytes } from "@/lib/signatures/sign";
import { getActiveSigningKey } from "@/lib/signatures/keys";
import { signaturePolicySchema } from "@/lib/enterprise/schemas";
import { storeFile } from "@/lib/admissions/storage";
import { notify } from "@/lib/notifications/send";
import { currentIpHash } from "@/lib/security/step-up";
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

async function documentDigest(documentId: string): Promise<string> {
  const doc = await prisma.generatedDocument.findUnique({ where: { id: documentId }, select: { pdfBlobUrl: true } });
  if (!doc?.pdfBlobUrl) throw coded("DOCUMENT_NOT_FOUND", 404, "GeneratedDocument with a PDF was not found.");
  const bytes = await fetchPdfBytes(doc.pdfBlobUrl);
  return createHash("sha256").update(bytes).digest("hex");
}

export async function createSignaturePolicy(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = signaturePolicySchema.parse(input);
    const row = await withAudit(
      { action: "signature.policy.create", entityType: "SignaturePolicy", roles: ["ADMIN"] },
      async (tx, actor) => {
        const created = await tx.signaturePolicy.create({
          data: {
            documentKind: data.documentKind as never,
            requiredSigners: data.requiredSigners, totalSignerSlots: data.totalSignerSlots,
            eligibleSignerRolesJson: data.eligibleSignerRolesJson as never,
            eligibleSignerUserIdsJson: (data.eligibleSignerUserIdsJson ?? null) as never,
            requireDistinctDepartments: data.requireDistinctDepartments,
            requireDistinctCampuses: data.requireDistinctCampuses,
            isActive: data.isActive,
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

export async function updateSignaturePolicy(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = signaturePolicySchema.partial().parse(input);
    const row = await withAudit(
      { action: "signature.policy.update", entityType: "SignaturePolicy", roles: ["ADMIN"] },
      async (tx) => {
        const updated = await tx.signaturePolicy.update({
          where: { id },
          data: {
            ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
            ...(data.requiredSigners !== undefined ? { requiredSigners: data.requiredSigners } : {}),
            ...(data.totalSignerSlots !== undefined ? { totalSignerSlots: data.totalSignerSlots } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

function isEligible(policy: { eligibleSignerRolesJson: unknown; eligibleSignerUserIdsJson: unknown }, actor: { id: string; role: string }): boolean {
  const roles = (policy.eligibleSignerRolesJson as string[] | null) ?? [];
  const whitelist = (policy.eligibleSignerUserIdsJson as string[] | null) ?? [];
  return roles.includes(actor.role) || whitelist.includes(actor.id);
}

export async function initiateMultiSigRequest(documentId: string, documentKind: string): Promise<ActionResult<{ id: string; threshold: number }>> {
  try {
    const parsed = z.object({ documentId: z.string().min(1), documentKind: z.string().min(1) }).parse({ documentId, documentKind });
    const actor = await requireRole("ADMIN", "REGISTRAR", "REGISTRAR_DIRECTOR");
    const policy = await prisma.signaturePolicy.findFirst({
      where: { documentKind: parsed.documentKind as never, isActive: true },
      orderBy: { createdAt: "desc" },
    });
    if (!policy) throw coded("NO_ACTIVE_POLICY", 422, `No active SignaturePolicy for ${parsed.documentKind}.`);
    const digest = await documentDigest(parsed.documentId);
    const row = await withAudit(
      { action: "signature.multisig.initiate", entityType: "MultiSignatureRequest", roles: ["ADMIN", "REGISTRAR", "REGISTRAR_DIRECTOR"], contextJson: { documentKind: parsed.documentKind } },
      async (tx) => {
        const created = await tx.multiSignatureRequest.create({
          data: {
            signaturePolicyId: policy.id, documentKind: parsed.documentKind as never, documentId: parsed.documentId,
            documentDigest: digest, initiatedById: actor.id,
            expiresAt: new Date(Date.now() + 7 * 86400000),
            threshold: policy.requiredSigners,
          },
          select: { id: true, threshold: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    const roles = (policy.eligibleSignerRolesJson as string[] | null) ?? [];
    const whitelist = (policy.eligibleSignerUserIdsJson as string[] | null) ?? [];
    const signers = await prisma.user.findMany({
      where: { OR: [{ role: { in: roles as never[] } }, ...(whitelist.length ? [{ id: { in: whitelist } }] : [])], isActive: true },
      select: { id: true },
    }).catch(() => []);
    for (const s of signers) {
      await notify({ recipientId: s.id, type: "signature.multisig.pending", title: "Multi-signature requested", body: `A ${parsed.documentKind} document awaits your signature (threshold ${policy.requiredSigners}).`, linkUrl: "/signatures/queue" }).catch(() => undefined);
    }
    revalidateTag("signatures-queue", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

async function signerContext(userId: string): Promise<{ departmentId: string | null; campusId: string | null }> {
  const faculty = await prisma.faculty.findFirst({ where: { userId }, select: { departmentId: true, campusId: true } }).catch(() => null);
  if (faculty) return { departmentId: faculty.departmentId, campusId: faculty.campusId };
  const scope = await prisma.userDepartmentScope.findFirst({ where: { userId, isActive: true, isDefault: true }, select: { departmentId: true, campusId: true } }).catch(() => null);
  return { departmentId: scope?.departmentId ?? null, campusId: scope?.campusId ?? null };
}

export async function contributeSignature(requestId: string, documentDigestAtSigning: string): Promise<ActionResult<{ id: string; status: string; count: number }>> {
  try {
    const parsed = z.object({ documentDigestAtSigning: z.string().trim().min(64) }).parse({ documentDigestAtSigning });
    const actor = await requireUser();
    const request = await prisma.multiSignatureRequest.findUniqueOrThrow({
      where: { id: requestId },
      include: { signaturePolicy: true, signatures: true },
    });
    if (request.status === "EXPIRED" || request.expiresAt < new Date()) {
      if (request.status !== "EXPIRED") {
        await prisma.multiSignatureRequest.update({ where: { id: requestId }, data: { status: "EXPIRED" } }).catch(() => undefined);
        await writeAudit({ actorId: actor.id, action: "signature.multisig.expire", entityType: "MultiSignatureRequest", entityId: requestId, actorRole: actor.role }).catch(() => undefined);
      }
      throw coded("REQUEST_EXPIRED", 410, "This multi-signature request has expired.");
    }
    if (!isEligible(request.signaturePolicy, actor)) throw new ForbiddenError("You are not an eligible signer for this policy.");
    if (request.signatures.some((s) => s.signerId === actor.id)) throw coded("ALREADY_SIGNED", 409, "You have already signed this document.");
    const currentDigest = await documentDigest(request.documentId);
    if (currentDigest !== parsed.documentDigestAtSigning || currentDigest !== request.documentDigest) {
      await writeAudit({ actorId: actor.id, action: "signature.multisig.contribute", entityType: "MultiSignatureRequest", entityId: requestId, actorRole: actor.role, outcome: "FAILURE", after: { reason: "DOCUMENT_DIGEST_MISMATCH" } }).catch(() => undefined);
      throw coded("DOCUMENT_DIGEST_MISMATCH", 409, "Document has changed since the request was created; refusing to sign.");
    }
    const ctx = await signerContext(actor.id);
    const policy = request.signaturePolicy;
    if (policy.requireDistinctDepartments && ctx.departmentId && request.signatures.some((s) => s.signerDepartmentId === ctx.departmentId)) {
      throw coded("DISTINCT_DEPARTMENT_REQUIRED", 422, "A signer from your department has already signed; distinct departments are required.");
    }
    const key = getActiveSigningKey();
    const signatureValue = cryptoSign(null, Buffer.from(currentDigest, "hex"), key.privateKey).toString("base64");
    const ipHash = await currentIpHash();
    const row = await withAudit(
      { action: "signature.multisig.contribute", entityType: "MultiSignatureRequest", roles: (request.signaturePolicy.eligibleSignerRolesJson as never) ?? ["ADMIN"], contextJson: { documentKind: request.documentKind } },
      async (tx) => {
        const contribution = await tx.multiSignatureContribution.create({
          data: {
            requestId, signerId: actor.id, signerRole: actor.role,
            signerDepartmentId: ctx.departmentId,
            signatureValue, publicKeyJwkJson: key.publicJwk as never,
            documentDigestAtSigning: currentDigest, ipHash,
          },
          select: { id: true },
        });
        const count = request.signatures.length + 1;
        const status = count >= request.threshold ? "QUORUM_REACHED" : "PARTIAL_QUORUM";
        await tx.multiSignatureRequest.update({
          where: { id: requestId },
          data: { status: status as never, ...(status === "QUORUM_REACHED" ? { completedAt: new Date() } : {}) },
        });
        return { entityId: contribution.id, value: contribution };
      },
    );
    void row;
    const countAfter = request.signatures.length + 1;
    if (countAfter >= request.threshold) {
      await embedSignatures(requestId).catch(() => undefined);
      await writeAudit({ actorId: actor.id, action: "signature.multisig.quorum", entityType: "MultiSignatureRequest", entityId: requestId, actorRole: actor.role, after: { count: countAfter, threshold: request.threshold } }).catch(() => undefined);
      await notify({ recipientId: request.initiatedById, type: "signature.multisig.quorum.reached", title: "Multi-signature quorum reached", body: "The document reached its signing threshold.", linkUrl: "/signatures/queue" }).catch(() => undefined);
    }
    revalidateTag("signatures-queue", "max");
    return { ok: true, data: { id: requestId, status: countAfter >= request.threshold ? "QUORUM_REACHED" : "PARTIAL_QUORUM", count: countAfter } };
  } catch (err) { return fail(err); }
}

async function embedSignatures(requestId: string): Promise<void> {
  const request = await prisma.multiSignatureRequest.findUniqueOrThrow({
    where: { id: requestId },
    include: { signatures: true },
  });
  const doc = await prisma.generatedDocument.findUnique({ where: { id: request.documentId }, select: { pdfBlobUrl: true, verificationCode: true } });
  if (!doc?.pdfBlobUrl) return;
  const bytes = await fetchPdfBytes(doc.pdfBlobUrl);
  const pdf = await PDFDocument.load(bytes);
  const payload = JSON.stringify({
    threshold: request.threshold,
    signers: request.signatures.map((s) => ({ signerId: s.signerId, signerRole: s.signerRole, signedAt: s.signedAt.toISOString(), signature: s.signatureValue, digest: s.documentDigestAtSigning })),
  });
  await pdf.attach(new TextEncoder().encode(payload), "multisig-signatures.json", { mimeType: "application/json", description: "Threshold multi-signature set (Phase 16)" });
  const finalBytes = await pdf.save();
  const url = await storeFile(`signed/multisig-${request.documentId}.pdf`, finalBytes, "application/pdf");
  await prisma.generatedDocument.update({ where: { id: request.documentId }, data: { pdfBlobUrl: url } });
}

export async function verifyMultiSignature(documentId: string): Promise<{ valid: boolean; threshold: number | null; count: number; signers: Array<{ signerId: string; signerRole: string; signedAt: string; valid: boolean }> }> {
  const request = await prisma.multiSignatureRequest.findFirst({
    where: { documentId },
    orderBy: { initiatedAt: "desc" },
    include: { signatures: true, signaturePolicy: true },
  }).catch(() => null);
  if (!request) return { valid: false, threshold: null, count: 0, signers: [] };
  const signers = request.signatures.map((s) => {
    let valid = false;
    try {
      const pub = createPublicKey({ key: s.publicKeyJwkJson as never, format: "jwk" });
      valid = cryptoVerify(null, Buffer.from(s.documentDigestAtSigning, "hex"), pub, Buffer.from(s.signatureValue, "base64"));
    } catch { valid = false; }
    return { signerId: s.signerId, signerRole: s.signerRole, signedAt: s.signedAt.toISOString(), valid };
  });
  const validCount = signers.filter((s) => s.valid).length;
  let distinctOk = true;
  if (request.signaturePolicy.requireDistinctDepartments) {
    const depts = request.signatures.map((s) => s.signerDepartmentId).filter(Boolean);
    distinctOk = new Set(depts).size === depts.length;
  }
  return {
    valid: validCount >= request.threshold && distinctOk,
    threshold: request.threshold,
    count: validCount,
    signers,
  };
}

export async function expireStaleRequests(): Promise<{ expired: number }> {
  const stale = await prisma.multiSignatureRequest.findMany({
    where: { status: { in: ["PENDING", "PARTIAL_QUORUM"] }, expiresAt: { lt: new Date() } },
    select: { id: true },
  }).catch(() => []);
  for (const s of stale) {
    await prisma.multiSignatureRequest.update({ where: { id: s.id }, data: { status: "EXPIRED" } }).catch(() => undefined);
    await writeAudit({ actorId: null, action: "signature.multisig.expire", entityType: "MultiSignatureRequest", entityId: s.id, after: { actorKind: "SYSTEM" } }).catch(() => undefined);
  }
  return { expired: stale.length };
}

export async function listMySignatureQueue(): Promise<Array<Record<string, unknown>>> {
  const actor = await requireUser();
  const policies = await prisma.signaturePolicy.findMany({ where: { isActive: true } }).catch(() => []);
  const eligiblePolicyIds = policies.filter((p) => isEligible(p, actor)).map((p) => p.id);
  const rows = await prisma.multiSignatureRequest.findMany({
    where: { status: { in: ["PENDING", "PARTIAL_QUORUM"] }, signaturePolicyId: { in: eligiblePolicyIds } },
    orderBy: { initiatedAt: "asc" },
    take: 100,
    include: { signatures: { select: { signerId: true } } },
  }).catch(() => []);
  return JSON.parse(JSON.stringify(rows.filter((r) => !r.signatures.some((s) => s.signerId === actor.id)))) as Array<Record<string, unknown>>;
}
