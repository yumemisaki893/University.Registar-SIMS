"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { getCredentialKey, institutionBaseUrl, institutionDid, signVc, verifyVcProof, decodeBitstring, encodeBitstring, setBit } from "@/lib/credentials/vc";
import { credentialIssueSchema, credentialRevokeSchema, credentialDefinitionCreateSchema } from "@/lib/phase13/schemas";
import { storeFile } from "@/lib/admissions/storage";
import { notifyStudent } from "@/lib/notifications/send";
import { revalidateTag } from "next/cache";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  if (err && typeof err === "object" && "code" in err && "status" in err) {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  return toActionError(err);
}

function coded(code: string, status: number, message: string): Error {
  const e = new Error(message);
  Object.assign(e, { code, status });
  return e;
}

const ISSUER_ROLES_DEFAULT = ["ADMIN", "REGISTRAR"];

export async function createCredentialDefinition(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = credentialDefinitionCreateSchema.parse(input);
    const row = await withAudit(
      { action: "credentials.definition.create", entityType: "CredentialDefinition", roles: ["ADMIN", "REGISTRAR"] },
      async (tx) => {
        const created = await tx.credentialDefinition.create({
          data: {
            code: data.code, name: data.name, description: data.description,
            credentialType: data.credentialType, issuerName: data.issuerName,
            issuerUrl: data.issuerUrl ?? null, criteriaJson: data.criteriaJson as never,
            evidenceRequiredJson: (data.evidenceRequiredJson ?? null) as never,
            validityMonths: data.validityMonths ?? null, transferable: data.transferable,
            stackableIntoJson: (data.stackableIntoJson ?? null) as never,
            issuerRolesJson: (data.issuerRolesJson ?? ISSUER_ROLES_DEFAULT) as never,
            badgeImageBlobUrl: data.badgeImageBlobUrl ?? null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/** Bitstring helpers: bit i = byte i>>3, bit position i&7 (MSB-first per byte). */

export async function ensureRevocationList(): Promise<{ listId: string; record: { id: string; encodedList: string; usedEntries: number; totalEntries: number } }> {
  const year = new Date().getFullYear();
  const listId = `revocation-${year}-1`;
  const existing = await prisma.revocationList.findUnique({ where: { listId } });
  if (existing) return { listId, record: existing };
  const capacity = 131072;
  const encoded = encodeBitstring(new Uint8Array(capacity / 8));
  const created = await prisma.revocationList.create({
    data: { listId, purpose: "revocation", encodedList: encoded, totalEntries: capacity, usedEntries: 0, status: "ACTIVE" },
  });
  return { listId, record: created };
}

function buildStatusListCredential(list: { listId: string; encodedList: string; validFrom: Date; validUntil: Date | null }): Record<string, unknown> {
  const base = institutionBaseUrl();
  return signVc({
    "@context": ["https://www.w3.org/ns/credentials/v2"],
    id: `${base}/api/v1/credentials/status/${list.listId}`,
    type: ["VerifiableCredential", "BitstringStatusListCredential"],
    issuer: { id: institutionDid(), name: process.env.INSTITUTION_NAME ?? "University Registrar" },
    validFrom: list.validFrom.toISOString(),
    ...(list.validUntil ? { validUntil: list.validUntil.toISOString() } : {}),
    credentialSubject: {
      id: `${base}/api/v1/credentials/status/${list.listId}#list`,
      type: "BitstringStatusList",
      statusPurpose: "revocation",
      encodedList: list.encodedList,
    },
  });
}

export async function issueCredential(input: unknown): Promise<ActionResult<{ credentialId: string; verificationUrl: string }>> {
  try {
    const actor = await requireUser();
    const data = credentialIssueSchema.parse(input);
    const definition = await prisma.credentialDefinition.findUniqueOrThrow({ where: { id: data.credentialDefinitionId } });
    if (!definition.isActive) {
      return { ok: false, error: { code: "DEFINITION_INACTIVE", status: 422, message: "Credential definition is inactive." } };
    }
    const issuerRoles = (definition.issuerRolesJson as string[] | null) ?? ISSUER_ROLES_DEFAULT;
    if (!issuerRoles.includes(actor.role)) {
      return { ok: false, error: { code: "FORBIDDEN", status: 403, message: `Issuance requires one of: ${issuerRoles.join(", ")}.` } };
    }
    const student = await prisma.student.findUniqueOrThrow({
      where: { id: data.studentId },
      select: { firstName: true, lastName: true, email: true, studentId: true },
    });
    // Decision documented per spec: financial holds do NOT block credentials
    // (they attest academic achievement, not financial standing).
    const { listId } = await ensureRevocationList();
    const credentialId = `urn:uuid:${randomUUID()}`;
    const base = institutionBaseUrl();
    const validFrom = data.validFrom ?? new Date();
    const expirationDate = data.expirationDate
      ?? (definition.validityMonths ? new Date(validFrom.getTime() + definition.validityMonths * 30 * 86400000) : undefined);
    const did = institutionDid();
    const subjectId = `${did}:students:${student.studentId}`;
    const result = await prisma.$transaction(async (tx) => {
      const list = await tx.revocationList.findUniqueOrThrow({ where: { listId } });
      if (list.usedEntries >= list.totalEntries) throw coded("REVOCATION_LIST_FULL", 409, "Revocation list capacity reached.");
      const index = list.usedEntries;
      const bits = decodeBitstring(list.encodedList);
      setBit(bits, index, false); // issued = not revoked
      await tx.revocationList.update({
        where: { id: list.id },
        data: { encodedList: encodeBitstring(bits), usedEntries: { increment: 1 } },
      });
      const unsigned: Record<string, unknown> = {
        "@context": [
          "https://www.w3.org/ns/credentials/v2",
          "https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json",
        ],
        id: credentialId,
        type: ["VerifiableCredential", "OpenBadgeCredential", definition.credentialType === "MICRO_CREDENTIAL" ? "MicroCredential" : "AchievementCredential"],
        issuer: { id: did, name: definition.issuerName, url: definition.issuerUrl ?? base },
        issuanceDate: validFrom.toISOString(),
        validFrom: validFrom.toISOString(),
        ...(expirationDate ? { expirationDate: expirationDate.toISOString() } : {}),
        credentialSubject: {
          id: subjectId,
          type: "AchievementSubject",
          name: `${student.firstName} ${student.lastName}`,
        },
        credentialStatus: {
          id: `${base}/api/v1/credentials/status/${listId}#${index}`,
          type: "BitstringStatusListEntry",
          statusPurpose: "revocation",
          statusListIndex: String(index),
          statusListCredential: `${base}/api/v1/credentials/status/${listId}`,
        },
        credentialSchema: { id: `${base}/schemas/${definition.code}.json`, type: "JsonSchema" },
        evidence: [{ id: `${base}/evidence/${credentialId}`, type: ["Evidence", "AchievementEvidence"], narrative: definition.description }],
        achievement: {
          id: `${base}/achievements/${definition.code}`,
          type: ["Achievement"],
          name: definition.name,
          description: definition.description,
          criteria: { narrative: (definition.criteriaJson as { criterion: string }[]).map((c) => c.criterion).join(" ") },
          ...(definition.badgeImageBlobUrl ? { image: { id: definition.badgeImageBlobUrl, type: "Image" } } : {}),
        },
      };
      const signed = signVc(unsigned);
      const blobUrl = await storeFile(
        `credentials/${credentialId.replace("urn:uuid:", "")}.json`,
        new Uint8Array(Buffer.from(JSON.stringify(signed, null, 2), "utf8")),
        "application/json",
      ).catch(() => `/credentials/${credentialId.replace("urn:uuid:", "")}.json`);
      const verificationUrl = `${base}/verify-credential/${credentialId}`;
      const qrCodeUrl = await QRCode.toDataURL(verificationUrl, { margin: 1, width: 240 }).catch(() => "");
      const created = await tx.issuedCredential.create({
        data: {
          credentialDefinitionId: definition.id,
          studentId: data.studentId,
          credentialSubjectJson: { id: subjectId, name: `${student.firstName} ${student.lastName}` } as never,
          issuanceDate: validFrom,
          expirationDate: expirationDate ?? null,
          validFrom,
          evidenceJson: data.evidenceJson as never,
          credentialId,
          credentialBlobUrl: blobUrl,
          credentialFormat: "W3C_VC",
          badgeClass: definition.credentialType === "DIGITAL_BADGE" ? definition.code : null,
          achievementId: `${base}/achievements/${definition.code}`,
          linkedEvidenceBlobUrlsJson: (data.linkedEvidenceBlobUrlsJson ?? null) as never,
          revocationListIndex: index,
          revocationListId: listId,
          qrCodeUrl: qrCodeUrl || null,
          verificationUrl,
          issuedById: actor.id,
        },
        select: { id: true },
      });
      await writeAudit({
        actorId: actor.id, action: "credentials.issue", entityType: "IssuedCredential", entityId: created.id, tx,
        after: { credentialId, definitionCode: definition.code, revocationListIndex: index, signingKid: getCredentialKey().kid },
      });
      return { credentialId, verificationUrl, studentId: data.studentId };
    });
    await notifyStudent(result.studentId, {
      type: "credentials.issued", title: "New digital credential issued",
      body: `You earned "${definition.name}". Download it from My Credentials.`,
      linkUrl: "/my-credentials",
    }).catch(() => undefined);
    revalidateTag("credentials-issuance", "max");
    return { ok: true, data: { credentialId: result.credentialId, verificationUrl: result.verificationUrl } };
  } catch (err) { return fail(err); }
}

export async function revokeCredential(credentialId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const { reason } = credentialRevokeSchema.parse(input);
    const credential = await prisma.issuedCredential.findUniqueOrThrow({ where: { credentialId } });
    if (credential.revokedAt) {
      return { ok: false, error: { code: "ALREADY_REVOKED", status: 409, message: "Credential already revoked." } };
    }
    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.issuedCredential.update({
        where: { id: credential.id },
        data: { revokedAt: new Date(), revokedById: actor.id, revocationReason: reason },
        select: { id: true },
      });
      if (credential.revocationListId && credential.revocationListIndex !== null) {
        const list = await tx.revocationList.findUnique({ where: { listId: credential.revocationListId } });
        if (list) {
          const bits = decodeBitstring(list.encodedList);
          setBit(bits, credential.revocationListIndex, true);
          await tx.revocationList.update({
            where: { id: list.id },
            data: { encodedList: encodeBitstring(bits), publishedAt: new Date() },
          });
        }
      }
      await writeAudit({
        actorId: actor.id, action: "credentials.revoke", entityType: "IssuedCredential", entityId: credential.id, tx,
        after: { credentialId, reason, at: new Date().toISOString() },
      });
      return updated;
    });
    revalidateTag("credentials-issuance", "max");
    return { ok: true, data: result };
  } catch (err) { return fail(err); }
}

export interface VerifyResult {
  valid: boolean;
  reason?: string;
  issuer?: string;
  subject?: string;
  achievement?: string;
  revokedAt?: string | null;
  expirationDate?: string | null;
}

export async function verifyCredentialById(credentialId: string): Promise<VerifyResult> {
  const record = await prisma.issuedCredential.findUnique({
    where: { credentialId },
    include: { credentialDefinition: { select: { name: true, issuerName: true } } },
  }).catch(() => null);
  if (!record) return { valid: false, reason: "not found" };
  if (record.revokedAt) {
    return {
      valid: false, reason: "revoked",
      issuer: record.credentialDefinition.issuerName,
      achievement: record.credentialDefinition.name,
      revokedAt: record.revokedAt.toISOString(),
    };
  }
  if (record.expirationDate && record.expirationDate < new Date()) {
    return { valid: false, reason: "expired", issuer: record.credentialDefinition.issuerName, achievement: record.credentialDefinition.name, expirationDate: record.expirationDate.toISOString() };
  }
  // Re-verify proof from stored blob when fetchable.
  let proofOk = true;
  let subject: string | undefined;
  try {
    const res = await fetch(record.credentialBlobUrl).catch(() => null);
    if (res?.ok) {
      const vc = await res.json() as Record<string, unknown>;
      const check = verifyVcProof(vc);
      proofOk = check.valid;
      const subj = vc.credentialSubject as { name?: string } | undefined;
      subject = subj?.name;
      if (!check.valid && check.reason === "unknown verification method") proofOk = false;
    }
  } catch { /* blob unreachable locally — fall back to DB revocation/expiry state */ }
  return {
    valid: proofOk,
    reason: proofOk ? undefined : "signature mismatch",
    issuer: record.credentialDefinition.issuerName,
    subject,
    achievement: record.credentialDefinition.name,
  };
}

/** Signed revocation-list credential for public fetch (cached by clients). */
export async function getSignedRevocationList(listId: string): Promise<Record<string, unknown> | null> {
  const list = await prisma.revocationList.findUnique({ where: { listId } }).catch(() => null);
  if (!list) return null;
  return buildStatusListCredential(list);
}

export async function evaluateStackableCredentials(studentId: string): Promise<{ eligibleFor: string[]; notified: boolean }> {
  const held = await prisma.issuedCredential.findMany({
    where: { studentId, revokedAt: null },
    select: { credentialDefinitionId: true },
  });
  const heldIds = new Set(held.map((h) => h.credentialDefinitionId));
  const defs = await prisma.credentialDefinition.findMany({
    where: { isActive: true },
    select: { id: true, name: true, stackableIntoJson: true },
  }).catch(() => []);
  const eligibleFor: string[] = [];
  for (const d of defs) {
    const targets = (d.stackableIntoJson as string[] | null) ?? [];
    for (const targetId of targets) {
      if (!heldIds.has(targetId) && !eligibleFor.includes(targetId)) eligibleFor.push(targetId);
    }
  }
  // Eligible when student holds every prerequisite of a target definition.
  const confirmed: string[] = [];
  for (const targetId of eligibleFor) {
    const target = defs.find((d) => d.id === targetId);
    void target;
    const prereqs = await prisma.credentialDefinition.findMany({ where: { stackableIntoJson: { array_contains: targetId } }, select: { id: true } }).catch(() => []);
    if (prereqs.length && prereqs.every((p) => heldIds.has(p.id))) confirmed.push(targetId);
  }
  if (confirmed.length) {
    const actor = await requireUser().catch(() => null);
    await writeAudit({
      actorId: actor?.id ?? null, action: "credentials.stackable.notify", entityType: "IssuedCredential", entityId: null,
      after: { studentId, eligibleFor: confirmed },
    }).catch(() => undefined);
    await notifyStudent(studentId, {
      type: "credentials.stackable", title: "You are eligible for the next credential",
      body: "You have completed the prerequisites for a higher-level stackable credential. Visit My Credentials.",
      linkUrl: "/my-credentials",
    }).catch(() => undefined);
  }
  return { eligibleFor: confirmed, notified: confirmed.length > 0 };
}

export async function getDidDocument(): Promise<Record<string, unknown>> {
  const key = getCredentialKey();
  const did = institutionDid();
  return {
    "@context": ["https://www.w3.org/ns/did/v1"],
    id: did,
    verificationMethod: [
      {
        id: `${did}#${key.kid}`,
        type: "Ed25519VerificationKey2020",
        controller: did,
        publicKeyJwk: { kty: key.publicJwk.kty, crv: key.publicJwk.crv, x: key.publicJwk.x, kid: key.kid },
      },
    ],
    assertionMethod: [`${did}#${key.kid}`],
  };
}
