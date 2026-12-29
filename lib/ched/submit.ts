"use server";

import { createHash, randomUUID, sign as cryptoSign } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { buildGraduateExtract, buildHemisExtract, buildProgramExtract } from "@/lib/reports/hemis";
import { chedSubmissionSchema } from "@/lib/enterprise/schemas";
import { endpointForType, chedConfig } from "@/lib/ched/submission-config";
import { canonicalize } from "@/lib/credentials/vc";
import { getActiveSigningKey } from "@/lib/signatures/keys";
import { storeFile } from "@/lib/admissions/storage";
import { notify } from "@/lib/notifications/send";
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

const CHED_ROLES = ["ADMIN", "REGISTRAR_DIRECTOR", "REGISTRAR"] as const;

async function buildPayload(input: z.infer<typeof chedSubmissionSchema>, actorId: string): Promise<Record<string, unknown>> {
  switch (input.submissionType) {
    case "HEMIS_ENROLLMENT": {
      const extract = await buildHemisExtract(input.termId as string, actorId);
      return { submissionType: input.submissionType, academicYear: input.academicYear, semester: input.semester ?? null, campusId: input.campusId ?? null, extract };
    }
    case "HEMIS_GRADUATES": {
      const extract = await buildGraduateExtract(input.academicYear);
      return { submissionType: input.submissionType, academicYear: input.academicYear, extract };
    }
    case "HEMIS_PROGRAMS": {
      const termId = input.termId ?? (await prisma.term.findFirst({ where: { active: true }, select: { id: true } }))?.id;
      if (!termId) throw Object.assign(new Error("HEMIS_PROGRAMS needs a termId (no active term found)."), { code: "TERM_REQUIRED", status: 422 });
      const extract = await buildProgramExtract(termId);
      return { submissionType: input.submissionType, academicYear: input.academicYear, extract };
    }
    case "HEIDA_FACULTY": {
      const faculty = await prisma.faculty.findMany({
        where: { isActive: true, ...(input.campusId ? { campusId: input.campusId } : {}) },
        select: { employeeId: true, firstName: true, lastName: true, department: true, departmentId: true, position: true, employmentStatus: true, specialization: true },
        take: 10000,
      });
      return { submissionType: input.submissionType, academicYear: input.academicYear, faculty };
    }
    case "HEIDA_FACILITIES": {
      const [campuses, departments] = await Promise.all([
        prisma.institutionCampus.findMany({ select: { code: true, name: true, city: true, isActive: true } }),
        prisma.department.findMany({ where: { isActive: true }, select: { code: true, name: true, type: true, officeLocation: true, campus: { select: { code: true } } } }),
      ]);
      return { submissionType: input.submissionType, academicYear: input.academicYear, campuses, departments };
    }
    case "GRADUATE_TRACER": {
      const placements = await prisma.placementRecord.findMany({
        where: { ...(input.termId ? { student: { enrollments: { some: { termId: input.termId } } } } : {}) },
        select: { employerName: true, jobTitle: true, startDate: true, isRelatedToField: true },
        take: 10000,
      }).catch(() => []);
      return { submissionType: input.submissionType, academicYear: input.academicYear, placementCount: placements.length, placements };
    }
    case "CHED_RESEARCH_REPORT": {
      const [projects, outputs, grants, ip] = await Promise.all([
        prisma.researchProject.count().catch(() => 0),
        prisma.researchOutput.count().catch(() => 0),
        prisma.researchGrant.aggregate({ _sum: { totalAmount: true, utilizedAmount: true } }).catch(() => null),
        prisma.iPDisclosure.count().catch(() => 0),
      ]);
      return { submissionType: input.submissionType, academicYear: input.academicYear, projects, outputs, grantTotal: grants?._sum.totalAmount ? Number(grants._sum.totalAmount) : 0, grantUtilized: grants?._sum.utilizedAmount ? Number(grants._sum.utilizedAmount) : 0, ipDisclosures: ip };
    }
    case "CHED_EXTENSION_REPORT": {
      const [programs, beneficiaries, activities] = await Promise.all([
        prisma.extensionProgram.count().catch(() => 0),
        prisma.extensionBeneficiary.count().catch(() => 0),
        prisma.extensionActivity.count().catch(() => 0),
      ]);
      return { submissionType: input.submissionType, academicYear: input.academicYear, programs, beneficiaries, activities };
    }
    case "COPC_ANNUAL_REPORT": {
      const cycles = await prisma.accreditationCycle.findMany({ select: { level: true, status: true, program: true, academicYear: true }, take: 500 }).catch(() => []);
      return { submissionType: input.submissionType, academicYear: input.academicYear, accreditationCycles: cycles };
    }
    default:
      return { submissionType: input.submissionType, academicYear: input.academicYear, note: "OTHER submission — operator-supplied payload assembled from institutional records." };
  }
}

export async function prepareSubmission(input: unknown): Promise<ActionResult<{ id: string; payloadDigest: string; status: string }>> {
  try {
    const data = chedSubmissionSchema.parse(input);
    const actor = await requireRole(...CHED_ROLES);
    const payload = await buildPayload(data, actor.id);
    const canonical = canonicalize(payload);
    const digest = createHash("sha256").update(canonical).digest("hex");
    const key = getActiveSigningKey();
    const signature = cryptoSign(null, Buffer.from(digest, "hex"), key.privateKey).toString("base64");
    const submissionKey = randomUUID();
    const payloadBlobUrl = await storeFile(
      `ched/${data.submissionType}/${submissionKey}.json`,
      new Uint8Array(Buffer.from(JSON.stringify({ payload, digest, signature, kid: key.kid, signedAt: new Date().toISOString() }, null, 2), "utf8")),
      "application/json",
    );
    const row = await withAudit(
      { action: "ched.submission.prepare", entityType: "ChedSubmission", roles: [...CHED_ROLES], campusId: data.campusId ?? null },
      async (tx) => {
        const created = await tx.chedSubmission.create({
          data: {
            submissionType: data.submissionType, academicYear: data.academicYear,
            semester: data.semester ?? null, termId: data.termId ?? null, campusId: data.campusId ?? null,
            payloadBlobUrl, payloadDigest: digest, submittedById: actor.id,
            status: "QUEUED", signedByUs: true, signatureMethod: "Ed25519-detached-sha256",
          },
          select: { id: true, status: true },
        });
        return { entityId: created.id, value: { id: created.id, payloadDigest: digest, status: created.status } };
      },
    );
    revalidateTag("ched-submission-status", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

async function logAttempt(submissionId: string, attemptNumber: number, data: { httpStatus?: number; responseSnippet?: string; errorCode?: string; errorMessage?: string; durationMs?: number }): Promise<void> {
  await prisma.chedSubmissionLog.create({
    data: { submissionId, attemptNumber, ...data },
  }).catch(() => undefined);
}

export async function submitToChed(submissionId: string): Promise<ActionResult<{ id: string; status: string; referenceNumber: string | null }>> {
  try {
    const actor = await requireRole(...CHED_ROLES);
    const submission = await prisma.chedSubmission.findUniqueOrThrow({ where: { id: submissionId } });
    if (submission.attempts >= 5) {
      return { ok: false, error: { code: "RETRY_EXHAUSTED", status: 409, message: "Submission has exhausted 5 attempts; correct and resubmit as a new submission." } };
    }
    const attemptNumber = submission.attempts + 1;
    const cfg = chedConfig();
    const started = Date.now();

    // Sandbox simulation (no fabricated production endpoint).
    if (cfg.sandbox) {
      const referenceNumber = `SANDBOX-${submission.payloadDigest.slice(0, 8).toUpperCase()}`;
      const ackUrl = await storeFile(
        `ched/${submission.submissionType}/${submission.id}-ack.json`,
        new Uint8Array(Buffer.from(JSON.stringify({ sandbox: true, referenceNumber, acceptedAt: new Date().toISOString(), digest: submission.payloadDigest }), "utf8")),
        "application/json",
      ).catch(() => submission.payloadBlobUrl);
      await prisma.chedSubmission.update({
        where: { id: submissionId },
        data: { status: "ACCEPTED", attempts: attemptNumber, lastAttemptAt: new Date(), referenceNumber, acknowledgmentBlobUrl: ackUrl, nextRetryAt: null },
      });
      await logAttempt(submissionId, attemptNumber, { httpStatus: 200, responseSnippet: `SANDBOX accepted ref ${referenceNumber}`, durationMs: Date.now() - started });
      await writeAudit({ actorId: actor.id, action: "ched.submission.submit", entityType: "ChedSubmission", entityId: submissionId, actorRole: actor.role, after: { sandbox: true, referenceNumber } }).catch(() => undefined);
      revalidateTag("ched-submission-status", "max");
      return { ok: true, data: { id: submissionId, status: "ACCEPTED", referenceNumber } };
    }

    const endpoint = endpointForType(submission.submissionType);
    if (!endpoint.url) {
      await prisma.chedSubmission.update({
        where: { id: submissionId },
        data: { status: "MANUAL_OVERRIDE", attempts: attemptNumber, lastAttemptAt: new Date() },
      });
      await logAttempt(submissionId, attemptNumber, { errorCode: "NO_ENDPOINT_CONFIGURED", errorMessage: "No CHED endpoint configured for this submission type; package is ready for manual portal upload.", durationMs: Date.now() - started });
      revalidateTag("ched-submission-status", "max");
      return { ok: true, data: { id: submissionId, status: "MANUAL_OVERRIDE", referenceNumber: null } };
    }

    const payloadText = await fetch(submission.payloadBlobUrl).then((r) => r.text()).catch(() => "");
    const res = await fetch(endpoint.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(endpoint.secret ? { Authorization: `Bearer ${endpoint.secret}` } : {}),
        ...(endpoint.clientId ? { "X-Client-Id": endpoint.clientId } : {}),
        "X-Payload-Digest": submission.payloadDigest,
      },
      body: payloadText,
      signal: AbortSignal.timeout(30000),
    }).catch((e) => { throw Object.assign(new Error(`CHED endpoint unreachable: ${e instanceof Error ? e.message : "fetch failed"}`), { code: "CHED_UNREACHABLE", status: 502 }); });
    const text = await res.text().catch(() => "");
    const durationMs = Date.now() - started;
    if (res.ok) {
      let referenceNumber: string | null = null;
      try {
        const j = JSON.parse(text) as Record<string, unknown>;
        referenceNumber = typeof j.referenceNumber === "string" ? j.referenceNumber : typeof j.reference === "string" ? j.reference : null;
      } catch { /* keep null */ }
      const ackUrl = await storeFile(`ched/${submission.submissionType}/${submission.id}-response.txt`, new Uint8Array(Buffer.from(text, "utf8")), "text/plain").catch(() => null);
      await prisma.chedSubmission.update({
        where: { id: submissionId },
        data: { status: "ACCEPTED", attempts: attemptNumber, lastAttemptAt: new Date(), referenceNumber, responseBlobUrl: ackUrl, nextRetryAt: null },
      });
      await logAttempt(submissionId, attemptNumber, { httpStatus: res.status, responseSnippet: text.slice(0, 500), durationMs });
      await writeAudit({ actorId: actor.id, action: "ched.submission.submit", entityType: "ChedSubmission", entityId: submissionId, actorRole: actor.role, after: { referenceNumber, httpStatus: res.status } }).catch(() => undefined);
      await notify({ recipientId: submission.submittedById, type: "ched.submission.accepted", title: "CHED submission accepted", body: `${submission.submissionType} ${submission.academicYear} accepted${referenceNumber ? ` (ref ${referenceNumber})` : ""}.`, linkUrl: `/admin/ched-submissions/${submissionId}` }).catch(() => undefined);
      revalidateTag("ched-submission-status", "max");
      return { ok: true, data: { id: submissionId, status: "ACCEPTED", referenceNumber } };
    }
    const nextRetryAt = new Date(Date.now() + Math.pow(2, attemptNumber) * 3600000);
    await prisma.chedSubmission.update({
      where: { id: submissionId },
      data: {
        status: attemptNumber >= 5 ? "RETRY_EXHAUSTED" : "FAILED",
        attempts: attemptNumber, lastAttemptAt: new Date(), nextRetryAt: attemptNumber < 5 ? nextRetryAt : null,
        errorMessage: `HTTP ${res.status}: ${text.slice(0, 300)}`,
      },
    });
    await logAttempt(submissionId, attemptNumber, { httpStatus: res.status, responseSnippet: text.slice(0, 500), errorCode: `HTTP_${res.status}`, errorMessage: text.slice(0, 300), durationMs });
    await writeAudit({ actorId: actor.id, action: "ched.submission.submit", entityType: "ChedSubmission", entityId: submissionId, actorRole: actor.role, outcome: "FAILURE", after: { httpStatus: res.status } }).catch(() => undefined);
    await notify({ recipientId: submission.submittedById, type: "ched.submission.rejected", title: "CHED submission rejected/failed", body: `${submission.submissionType}: HTTP ${res.status}. See submission log.`, linkUrl: `/admin/ched-submissions/${submissionId}` }).catch(() => undefined);
    revalidateTag("ched-submission-status", "max");
    return { ok: true, data: { id: submissionId, status: attemptNumber >= 5 ? "RETRY_EXHAUSTED" : "FAILED", referenceNumber: null } };
  } catch (err) { return fail(err); }
}

export async function retryFailedSubmissions(): Promise<{ retried: number; accepted: number }> {
  const due = await prisma.chedSubmission.findMany({
    where: { status: { in: ["FAILED", "QUEUED"] }, attempts: { lt: 5 }, OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: new Date() } }] },
    take: 50,
    select: { id: true },
  }).catch(() => []);
  let accepted = 0;
  for (const s of due) {
    const r = await submitToChed(s.id).catch(() => null);
    if (r?.ok && r.data.status === "ACCEPTED") accepted++;
  }
  await writeAudit({ actorId: null, action: "ched.submission.retry", entityType: "ChedSubmission", entityId: null, after: { retried: due.length, accepted, actorKind: "SYSTEM" } }).catch(() => undefined);
  return { retried: due.length, accepted };
}

export async function reconcileSubmission(submissionId: string): Promise<ActionResult<{ summary: string; discrepancies: string[] }>> {
  try {
    const actor = await requireRole(...CHED_ROLES);
    const submission = await prisma.chedSubmission.findUniqueOrThrow({ where: { id: submissionId } });
    const discrepancies: string[] = [];
    let summary = `Status ${submission.status}`;
    const ackUrl = submission.acknowledgmentBlobUrl ?? submission.responseBlobUrl;
    if (ackUrl) {
      const text = await fetch(ackUrl).then((r) => r.text()).catch(() => "");
      try {
        const j = JSON.parse(text) as Record<string, unknown>;
        if (typeof j.acceptedCount === "number") summary += `; CHED acceptedCount=${j.acceptedCount}`;
        if (typeof j.referenceNumber === "string" && submission.referenceNumber && j.referenceNumber !== submission.referenceNumber) {
          discrepancies.push(`Reference mismatch: local ${submission.referenceNumber} vs CHED ${j.referenceNumber}`);
        }
      } catch { /* non-JSON ack: presence is the reconciliation signal */ }
    } else {
      discrepancies.push("No acknowledgment/response artifact stored yet.");
    }
    if (submission.status === "ACCEPTED" && discrepancies.length === 0) {
      await prisma.chedSubmission.update({ where: { id: submissionId }, data: { status: "ACKNOWLEDGED" } });
      summary += "; marked ACKNOWLEDGED.";
    }
    await logAttempt(submissionId, submission.attempts, { responseSnippet: `Reconcile: ${summary} ${discrepancies.join("; ")}`.slice(0, 500) });
    await writeAudit({ actorId: actor.id, action: "ched.submission.reconcile", entityType: "ChedSubmission", entityId: submissionId, actorRole: actor.role, after: { summary, discrepancies } }).catch(() => undefined);
    return { ok: true, data: { summary, discrepancies } };
  } catch (err) { return fail(err); }
}

/** Manual fallback: operator uploads the package themselves and records the CHED reference. */
export async function recordManualSubmission(submissionId: string, referenceNumber: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ referenceNumber: z.string().trim().min(3) }).parse({ referenceNumber });
    const actor = await requireUser();
    const row = await withAudit(
      { action: "ched.submission.manual.record", entityType: "ChedSubmission", roles: [...CHED_ROLES] },
      async (tx) => {
        const updated = await tx.chedSubmission.update({
          where: { id: submissionId },
          data: { status: "ACKNOWLEDGED", referenceNumber: parsed.referenceNumber, submittedAt: new Date(), attempts: { increment: 1 } },
          select: { id: true },
        });
        return { entityId: submissionId, value: updated };
      },
    );
    void actor;
    revalidateTag("ched-submission-status", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function listChedSubmissions(): Promise<Array<Record<string, unknown>>> {
  await requireRole(...CHED_ROLES);
  const rows = await prisma.chedSubmission.findMany({ orderBy: { submittedAt: "desc" }, take: 100, include: { logs: { orderBy: { attemptNumber: "desc" }, take: 5 } } }).catch(() => []);
  return JSON.parse(JSON.stringify(rows)) as Array<Record<string, unknown>>;
}
