"use server";

import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { del, put } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { notify, notifyStudent } from "@/lib/notifications/send";
import { buildPdfFromPngs } from "@/lib/documents/pdf";
import { assertNoHold, assertNoFinancialHold } from "@/lib/holds/checks";
import type { DocumentKind } from "@/generated/prisma/client";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err && typeof err === "object" && "code" in err && (err as unknown as { code: string }).code === "CONDUCT_CLEARANCE_REQUIRED") {
    return { ok: false, error: { code: "CONDUCT_CLEARANCE_REQUIRED", status: 409, message: (err as unknown as Error).message } };
  }
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  return toActionError(err);
}

const MAX_DOC_PSD_BYTES = 100 * 1024 * 1024;

const docUploadSchema = z.object({
  kind: z.enum(["TRANSCRIPT_OF_RECORDS", "DIPLOMA", "CERTIFICATE_OF_ENROLLMENT", "CERTIFICATE_OF_GRADES", "CERTIFICATE_OF_COMPLETION"]),
  name: z.string().trim().min(1),
  description: z.string().trim().optional(),
  pageWidthPx: z.coerce.number().int().positive().default(2480),
  pageHeightPx: z.coerce.number().int().positive().default(3508),
  pageCount: z.coerce.number().int().min(1).default(1),
});

export async function uploadDocumentTemplate(
  file: File,
  metaInput: unknown,
): Promise<ActionResult<{ templateId: string; psdParsedCacheKey: string }>> {
  try {
    const actor = await requireRole("ADMIN");
    const meta = docUploadSchema.parse(metaInput);
    if (!/\.psd$/i.test(file.name) && file.type !== "image/vnd.adobe.photoshop") {
      throw new Error("Only .psd document templates are accepted.");
    }
    if (file.size > MAX_DOC_PSD_BYTES) {
      throw new Error(`PSD is ${(file.size / 1024 / 1024).toFixed(1)} MB — maximum is 100 MB.`);
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const hash = createHash("sha256").update(buffer).digest("hex");
    const blob = await put(`document-templates/${actor.id}/${hash}.psd`, buffer, {
      access: "public",
      contentType: "image/vnd.adobe.photoshop",
    });
    const result = await withAudit(
      { action: "document.template.upload", entityType: "DocumentTemplate", roles: ["ADMIN"] },
      async (tx) => {
        const row = await tx.documentTemplate.create({
          data: {
            kind: meta.kind as DocumentKind,
            name: meta.name,
            description: meta.description ?? null,
            psdBlobUrl: blob.url,
            psdBlobKey: blob.pathname,
            psdParsedCacheKey: hash,
            psdSizeBytes: file.size,
            pageWidthPx: meta.pageWidthPx,
            pageHeightPx: meta.pageHeightPx,
            layerMappingJson: {} as never,
            pageCount: meta.pageCount,
            createdById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: row.id, value: { templateId: row.id, psdParsedCacheKey: hash } };
      },
    );
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function updateDocumentMapping(
  templateId: string,
  mapping: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN");
    const parsed = z.record(z.string(), z.object({ layerName: z.string().min(1), fontOverride: z.string().optional() })).parse(mapping);
    const before = await prisma.documentTemplate.findUnique({ where: { id: templateId } });
    if (!before) throw new Error("Document template not found.");
    await withAudit(
      {
        action: "document.template.map",
        entityType: "DocumentTemplate",
        roles: ["ADMIN"],
        loadBefore: async () => ({ mapping: before.layerMappingJson }),
      },
      async (tx) => {
        await tx.documentTemplate.update({ where: { id: templateId }, data: { layerMappingJson: parsed as never } });
        return { entityId: templateId, value: { id: templateId } };
      },
    );
    return { ok: true, data: { id: templateId } };
  } catch (err) {
    return fail(err);
  }
}

export async function getDocumentTemplates(kind?: string): Promise<ActionResult<Record<string, unknown>[]>> {
  try {
    await requireUser();
    const rows = await prisma.documentTemplate.findMany({
      where: { isActive: true, ...(kind ? { kind: kind as DocumentKind } : {}) },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });
    return { ok: true, data: JSON.parse(JSON.stringify(rows)) as Record<string, unknown>[] };
  } catch (err) {
    return fail(err);
  }
}

/** Source data for the document compositor (values + transcript table rows). */
export async function getDocumentData(studentId: string, kind: string): Promise<ActionResult<Record<string, unknown>>> {
  try {
    const actor = await requireUser();
    if (actor.role === "STUDENT") {
      const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
      if (!me?.linkedStudentId || me.linkedStudentId !== studentId) throw new ForbiddenError("Students may view only their own documents.");
    } else if (actor.role !== "ADMIN" && actor.role !== "REGISTRAR" && actor.role !== "FACULTY") {
      throw new ForbiddenError("Forbidden.");
    }
    const student = await prisma.student.findUniqueOrThrow({ where: { id: studentId } });
    const isTranscriptKind = kind === "TRANSCRIPT_OF_RECORDS" || kind === "CERTIFICATE_OF_GRADES";
    const enrollments = await prisma.enrollment.findMany({
      where: {
        studentId,
        softDeleted: false,
        ...(isTranscriptKind
          ? { status: "COMPLETED", gradeApproved: true }
          : { status: { in: ["ENROLLED", "COMPLETED"] } }),
      },
      orderBy: { term: { startDate: "asc" } },
      include: { section: { include: { subject: true } }, term: true },
    });
    const rows = enrollments.map((e) => ({
      term: e.term.code,
      code: e.section.subject.code,
      title: e.section.subject.title,
      units: String(e.section.subject.units),
      grade: e.gradeApproved ? (e.grade ?? "") : "",
      remarks: e.gradeRemarks ?? "",
    }));
    const graded = enrollments.filter((e) => e.gradeApproved && e.grade && /^\d\.\d{2}$/.test(e.grade));
    const gwa = graded.length
      ? (graded.reduce((s, e) => s + Number(e.grade) * e.section.subject.units, 0) /
          graded.reduce((s, e) => s + e.section.subject.units, 0)).toFixed(2)
      : "";
    const unitsEarned = enrollments
      .filter((e) => e.gradeApproved && e.grade && e.grade !== "5.00" && e.grade !== "FAIL")
      .reduce((s, e) => s + e.section.subject.units, 0);

    const activeTerm = await prisma.term.findFirst({ where: { active: true } });
    return {
      ok: true,
      data: {
        student: JSON.parse(JSON.stringify(student)),
        values: {
          STUDENT_NAME: `${student.lastName}, ${student.firstName}`,
          STUDENT_ID: student.studentId,
          LRN: student.lrn,
          PROGRAM: student.program,
          YEAR_LEVEL: `Year ${student.yearLevel}`,
          CURRICULUM: student.curriculumVersion,
          ISSUE_DATE: new Date().toISOString().slice(0, 10),
          ACADEMIC_YEAR: activeTerm?.academicYear ?? "",
          TERM_LABEL: activeTerm?.label ?? "",
          GWA: gwa,
          UNITS_EARNED: String(unitsEarned),
        },
        rows,
      },
    };
  } catch (err) {
    return fail(err);
  }
}

const issueSchema = z.object({
  templateId: z.string().min(1),
  studentId: z.string().min(1),
  purpose: z.string().trim().optional(),
  pageBlobUrls: z.array(z.url()).min(1),
  snapshotJson: z.unknown(),
  requestId: z.string().optional(),
  // Client pre-generates the code so it can embed the QR before upload;
  // the server uses it only if still unique (else the client must re-issue).
  verificationCode: z.string().regex(/^[A-Za-z0-9_-]{10}$/).optional(),
});

/**
 * Issue a document: page PNGs were uploaded client-side under
 * documents/{actorId}/{studentId}/{kind}/{code}/… — but the code is minted here,
 * so the client uploads under documents/{actorId}/{studentId}/{kind}/pending-{ts}/…
 * and the prefix is validated against actor+student (kind is checked against the template).
 * Server merges PNGs into an A4 PDF with pdf-lib (the ONLY server-side rendering step).
 */
export async function issueDocument(
  templateId: string,
  studentId: string,
  purpose: string | undefined,
  input: { pageBlobUrls: string[]; snapshot: unknown; verificationCode?: string; requestId?: string },
): Promise<ActionResult<{ documentId: string; verificationCode: string; pdfUrl: string }>> {
  try {
    const actor = await requireUser();
    if (actor.role !== "ADMIN" && actor.role !== "REGISTRAR") throw new ForbiddenError("Only Admin/Registrar may issue documents.");
    const data = issueSchema.parse({ templateId, studentId, purpose, pageBlobUrls: input.pageBlobUrls, snapshotJson: input.snapshot, verificationCode: input.verificationCode, requestId: input.requestId });
    const template = await prisma.documentTemplate.findUniqueOrThrow({ where: { id: templateId } });
    await prisma.student.findUniqueOrThrow({ where: { id: studentId } });
    // Phase 7 hard gate: holds block document issuance; transfer credentials
    // additionally require zero active BLOCKING FINANCIAL holds.
    await assertNoHold(studentId, "documents");
    if (template.kind === "HONORABLE_DISMISSAL" || template.kind === "TRANSFER_CREDENTIAL") {
      await assertNoFinancialHold(studentId);
    }
    // Conduct gate for character/No-record certificates (Phase 9 §3).
    if (["GOOD_MORAL_CERTIFICATE", "GOOD_MORAL_CHARACTER", "CERTIFICATE_OF_NO_DISCIPLINARY_CASE"].includes(template.kind)) {
      const { assertConductClear } = await import("@/lib/conduct/actions");
      try {
        await assertConductClear(studentId);
      } catch (err) {
        return fail(err);
      }
    }

    const prefix = `/documents/${actor.id}/${studentId}/${template.kind}/`;
    for (const url of data.pageBlobUrls) {
      const pathname = decodeURIComponent(new URL(url).pathname);
      if (!pathname.startsWith(prefix)) {
        throw new ForbiddenError("Page blob URL is outside the actor-scoped document prefix.");
      }
    }

    let verificationCode = data.verificationCode ?? randomBytes(8).toString("base64url").slice(0, 10);
    const clash = await prisma.generatedDocument.findUnique({ where: { verificationCode }, select: { id: true } });
    if (clash) {
      if (data.verificationCode) throw new Error("Verification code already taken — regenerate the document (new code) and re-issue.");
      for (let attempt = 0; attempt < 5; attempt++) {
        verificationCode = randomBytes(8).toString("base64url").slice(0, 10);
        const again = await prisma.generatedDocument.findUnique({ where: { verificationCode }, select: { id: true } });
        if (!again) break;
      }
    }

    const pngBytesList: Uint8Array[] = [];
    for (const url of data.pageBlobUrls) {
      const buf = await fetch(url).then((r) => r.arrayBuffer());
      pngBytesList.push(new Uint8Array(buf));
    }
    const pdfBytes = await buildPdfFromPngs(pngBytesList);
    const pdfBlob = await put(`documents/${actor.id}/${studentId}/${template.kind}/${verificationCode}/document.pdf`, Buffer.from(pdfBytes), {
      access: "private",
      contentType: "application/pdf",
    });

    const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
    const result = await withAudit(
      { action: "document.issue", entityType: "GeneratedDocument", roles: ["ADMIN", "REGISTRAR"] },
      async (tx) => {
        const row = await tx.generatedDocument.create({
          data: {
            studentId,
            templateId,
            kind: template.kind,
            pageBlobUrlsJson: data.pageBlobUrls as never,
            pdfBlobUrl: pdfBlob.url,
            verificationCode,
            verificationUrl: `${baseUrl}/verify-doc/${verificationCode}`,
            issuedById: actor.id,
            purpose: data.purpose ?? null,
            snapshotJson: data.snapshotJson as never,
          },
          select: { id: true },
        });
        // Phase 7: issuing against a DocumentRequest auto-completes it in the same tx.
        if (data.requestId) {
          await tx.documentRequest.update({
            where: { id: data.requestId },
            data: { status: "COMPLETED", processedById: actor.id, processedAt: new Date(), documentId: row.id },
          });
        }
        return { entityId: row.id, value: { documentId: row.id, verificationCode, pdfUrl: pdfBlob.url } };
      },
    );

    await import("@/lib/api/clients")
      .then((m) => m.fireDocumentWebhook("document.issued", { documentId: result.documentId, verificationCode, kind: template.kind, studentId }))
      .catch(() => undefined);
    await notifyStudent(studentId, {
      type: "document.issued",
      title: "Your document is ready",
      body: `${template.kind.replace(/_/g, " ").toLowerCase()} was issued${data.purpose ? ` (${data.purpose})` : ""}.`,
      linkUrl: "/my-documents",
      email: true,
    }).catch(() => undefined);

    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function revokeDocument(id: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ id: z.string().min(1), reason: z.string().trim().min(1) }).parse({ id, reason });
    const before = await prisma.generatedDocument.findUniqueOrThrow({ where: { id } });
    await withAudit(
      { action: "document.revoke", entityType: "GeneratedDocument", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.generatedDocument.update({
          where: { id },
          data: { revokedAt: new Date(), revokeReason: parsed.reason },
        });
        return { entityId: id, value: { id } };
      },
    );
    await import("@/lib/api/clients")
      .then((m) => m.fireDocumentWebhook("document.revoked", { documentId: before.id, verificationCode: before.verificationCode, kind: before.kind, studentId: before.studentId }))
      .catch(() => undefined);
    await notifyStudent(before.studentId, {
      type: "document.revoked",
      title: "Document revoked",
      body: `A document was revoked: ${parsed.reason}`,
      linkUrl: "/my-documents",
    }).catch(() => undefined);
    return { ok: true, data: { id } };
  } catch (err) {
    return fail(err);
  }
}

export async function requestDocument(
  kind: string,
  purpose?: string,
  copies = 1,
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const parsedKind = z.enum(["TRANSCRIPT_OF_RECORDS", "DIPLOMA", "CERTIFICATE_OF_ENROLLMENT", "CERTIFICATE_OF_GRADES", "CERTIFICATE_OF_COMPLETION"]).parse(kind);
    let studentId: string;
    if (actor.role === "STUDENT") {
      const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
      if (!me?.linkedStudentId) throw new ForbiddenError("No linked student record.");
      studentId = me.linkedStudentId;
    } else {
      throw new ForbiddenError("Students request their own documents.");
    }
    const result = await withAudit(
      { action: "document.request", entityType: "DocumentRequest", roles: ["STUDENT"] },
      async (tx) => {
        const row = await tx.documentRequest.create({
          data: { studentId, kind: parsedKind as DocumentKind, purpose: purpose ?? null, copies: Math.max(1, Math.min(20, copies)) },
          select: { id: true },
        });
        return { entityId: row.id, value: { id: row.id } };
      },
    );
    const staff = await prisma.user.findMany({ where: { role: { in: ["ADMIN", "REGISTRAR"] } }, select: { id: true } });
    for (const u of staff) {
      await notify({
        recipientId: u.id,
        type: "document.requested",
        title: "Document requested",
        body: `A student requested a ${parsedKind.replace(/_/g, " ").toLowerCase()}${purpose ? ` (${purpose})` : ""}.`,
        linkUrl: "/admin/document-requests",
      }).catch(() => undefined);
    }
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function startProcessingRequest(requestId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const before = await prisma.documentRequest.findUniqueOrThrow({ where: { id: requestId } });
    if (before.status !== "PENDING") throw new Error(`Request is ${before.status}, cannot start processing.`);
    await withAudit(
      { action: "document.request.process" as never, entityType: "DocumentRequest", roles: ["ADMIN", "REGISTRAR"], loadBefore: async () => before },
      async (tx, actor) => {
        await tx.documentRequest.update({ where: { id: requestId }, data: { status: "PROCESSING", processedById: actor.id } });
        return { entityId: requestId, value: { id: requestId } };
      },
    );
    return { ok: true, data: { id: requestId } };
  } catch (err) {
    return fail(err);
  }
}

export async function completeRequest(requestId: string, documentId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const before = await prisma.documentRequest.findUniqueOrThrow({ where: { id: requestId } });
    await prisma.generatedDocument.findUniqueOrThrow({ where: { id: documentId } });
    await withAudit(
      { action: "document.request.complete" as never, entityType: "DocumentRequest", roles: ["ADMIN", "REGISTRAR"], loadBefore: async () => before },
      async (tx, actor) => {
        await tx.documentRequest.update({
          where: { id: requestId },
          data: { status: "COMPLETED", processedById: actor.id, processedAt: new Date(), documentId },
        });
        return { entityId: requestId, value: { id: requestId } };
      },
    );
    await notifyStudent(before.studentId, {
      type: "document.request.status",
      title: "Document request completed",
      body: "Your requested document is ready in My Documents.",
      linkUrl: "/my-documents",
      email: true,
    }).catch(() => undefined);
    return { ok: true, data: { id: requestId } };
  } catch (err) {
    return fail(err);
  }
}

export async function rejectRequest(requestId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsedReason = z.string().trim().min(1, "A rejection reason is required.").parse(reason);
    const before = await prisma.documentRequest.findUniqueOrThrow({ where: { id: requestId } });
    await withAudit(
      { action: "document.request.reject" as never, entityType: "DocumentRequest", roles: ["ADMIN", "REGISTRAR"], loadBefore: async () => before },
      async (tx, actor) => {
        await tx.documentRequest.update({
          where: { id: requestId },
          data: { status: "REJECTED", processedById: actor.id, processedAt: new Date(), rejectionReason: parsedReason },
        });
        return { entityId: requestId, value: { id: requestId } };
      },
    );
    await notifyStudent(before.studentId, {
      type: "document.request.status",
      title: "Document request update",
      body: `Your document request was rejected: ${parsedReason}`,
      linkUrl: "/my-documents",
    }).catch(() => undefined);
    return { ok: true, data: { id: requestId } };
  } catch (err) {
    return fail(err);
  }
}

export async function getMyDocuments(): Promise<ActionResult<Record<string, unknown>[]>> {
  try {
    const actor = await requireUser();
    let studentId: string | null = null;
    if (actor.role === "STUDENT") {
      const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
      studentId = me?.linkedStudentId ?? null;
    }
    const where = studentId ? { studentId } : actor.role === "ADMIN" || actor.role === "REGISTRAR" ? {} : { id: "none" };
    const rows = await prisma.generatedDocument.findMany({
      where,
      orderBy: { issuedAt: "desc" },
      include: { template: { select: { name: true } } },
    });
    return { ok: true, data: JSON.parse(JSON.stringify(rows)) as Record<string, unknown>[] };
  } catch (err) {
    return fail(err);
  }
}

/** Authenticated PDF download bytes (private blobs never leak by URL alone). */
export async function getDocumentPdfBytes(id: string): Promise<ActionResult<{ base64: string; filename: string }>> {
  try {
    const actor = await requireUser();
    const doc = await prisma.generatedDocument.findUniqueOrThrow({ where: { id } });
    const isOwner = actor.role === "STUDENT" && (await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } }))?.linkedStudentId === doc.studentId;
    if (!isOwner && actor.role !== "ADMIN" && actor.role !== "REGISTRAR") {
      throw new ForbiddenError("You may download only your own documents.");
    }
    if (!doc.pdfBlobUrl) throw new Error("No PDF stored for this document.");
    // Private blobs: fetch server-side with the RW token (URL alone must not be usable).
    const token = process.env.BLOB_READ_WRITE_TOKEN ?? "";
    const res = await fetch(doc.pdfBlobUrl, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
    if (!res.ok) throw new Error(`PDF fetch failed (${res.status}).`);
    const buf = Buffer.from(await res.arrayBuffer());
    return { ok: true, data: { base64: buf.toString("base64"), filename: `${doc.kind.toLowerCase()}-${doc.verificationCode}.pdf` } };
  } catch (err) {
    return fail(err);
  }
}

/** Returns the actor-scoped upload prefix for document page uploads (client compositing). */
export async function getDocumentUploadInfo(
  templateId: string,
  studentId: string,
): Promise<ActionResult<{ pathnamePrefix: string; handleUploadUrl: string; clientPayload: string; kind: string }>> {
  try {
    const actor = await requireUser();
    if (actor.role !== "ADMIN" && actor.role !== "REGISTRAR") throw new ForbiddenError("Only Admin/Registrar may issue documents.");
    const template = await prisma.documentTemplate.findUniqueOrThrow({ where: { id: templateId } });
    await prisma.student.findUniqueOrThrow({ where: { id: studentId } });
    return {
      ok: true,
      data: {
        pathnamePrefix: `documents/${actor.id}/${studentId}/${template.kind}/pending-${Date.now()}/`,
        handleUploadUrl: "/api/blob/upload",
        clientPayload: JSON.stringify({ kind: "document-page", templateId, studentId }),
        kind: template.kind,
      },
    };
  } catch (err) {
    return fail(err);
  }
}

export async function exportDocumentLog(): Promise<ActionResult<{ filename: string; csv: string }>> {
  try {
    await requireRole("ADMIN", "REGISTRAR");
    const rows = await prisma.generatedDocument.findMany({
      orderBy: { issuedAt: "desc" },
      take: 10000,
      include: { student: { select: { studentId: true, firstName: true, lastName: true } }, template: { select: { name: true } } },
    });
    await withAudit(
      { action: "report.documents.export", entityType: "GeneratedDocument", roles: ["ADMIN", "REGISTRAR"] },
      async () => ({ entityId: null, value: { count: rows.length } }),
    );
    const esc = (v: unknown) => {
      const s = String(v ?? "");
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      "verificationCode,kind,studentId,studentName,template,purpose,issuedAt,revokedAt",
      ...rows.map((r) =>
        [r.verificationCode, r.kind, r.student.studentId, `${r.student.lastName}, ${r.student.firstName}`, r.template.name, r.purpose ?? "", r.issuedAt.toISOString(), r.revokedAt?.toISOString() ?? ""].map(esc).join(","),
      ),
    ];
    return { ok: true, data: { filename: "document-issuance-log.csv", csv: lines.join("\n") } };
  } catch (err) {
    return fail(err);
  }
}
