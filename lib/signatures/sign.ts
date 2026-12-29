"use server";

import { createHash, sign as cryptoSign } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { getActiveSigningKey } from "@/lib/signatures/keys";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  return toActionError(err);
}

async function fetchPdfBytes(pdfBlobUrl: string): Promise<Uint8Array> {
  const token = process.env.BLOB_READ_WRITE_TOKEN ?? "";
  // Dev fallback stores signed PDFs under public/ with a relative URL — resolve against the app origin.
  if (pdfBlobUrl.startsWith("/")) {
    const origins = [...new Set([process.env.NEXT_PUBLIC_APP_URL ?? "", "http://localhost:3101", "http://localhost:3000"].filter(Boolean))];
    let lastErr: unknown = null;
    for (const origin of origins) {
      try {
        const res = await fetch(new URL(pdfBlobUrl, origin).toString());
        if (res.ok) return new Uint8Array(await res.arrayBuffer());
        lastErr = new Error(`HTTP ${res.status}`);
      } catch (err) { lastErr = err; }
    }
    throw lastErr instanceof Error ? lastErr : new Error("Document PDF fetch failed.");
  }
  const res = await fetch(pdfBlobUrl, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
  if (!res.ok) throw new Error(`Document PDF fetch failed (${res.status}).`);
  return new Uint8Array(await res.arrayBuffer());
}

function hashBytes(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * Sign a GeneratedDocument's PDF with the institutional Ed25519 key.
 * The hash covers the PDF bytes BEFORE metadata embedding; embedding then
 * only sets document-info fields (title/author/subject/keywords) which do not
 * alter page content streams — verification recomputes over the stored bytes
 * as fetched, so sign the file you store: we embed first, then hash+sign the
 * final bytes and store the signed PDF back to Blob (new URL replaces pdfBlobUrl
 * only when the same URL is private-writable via put overwrite semantics of
 * the original pathname).
 */
export async function signDocument(documentId: string): Promise<ActionResult<{ signatureId: string; documentHash: string }>> {
  try {
    const actor = await requireRole("ADMIN", "REGISTRAR");
    const doc = await prisma.generatedDocument.findUniqueOrThrow({ where: { id: documentId } });
    if (!doc.pdfBlobUrl) throw new Error("Document has no PDF to sign (issue it with pdfBlobUrl first).");

    const key = getActiveSigningKey();
    const original = await fetchPdfBytes(doc.pdfBlobUrl);

    // Re-open with pdf-lib, embed signature metadata, hash the FINAL bytes.
    const pdf = await PDFDocument.load(original);
    pdf.setTitle(`${doc.kind} — ${doc.verificationCode}`);
    pdf.setAuthor("University Registrar");
    pdf.setSubject(`verification:${doc.verificationCode}`);
    pdf.setKeywords([`signature-kid:${key.kid}`, `document:${doc.id}`]);
    const finalBytes = await pdf.save();

    const documentHash = createHash("sha256").update(finalBytes).digest("hex");
    const signature = cryptoSign(null, Buffer.from(documentHash, "hex"), key.privateKey);
    const signatureValue = signature.toString("base64");

    let storedUrl: string;
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const { put } = await import("@vercel/blob");
      const stored = await put(`signed/${doc.verificationCode}.pdf`, Buffer.from(finalBytes), {
        access: "private",
        contentType: "application/pdf",
      });
      storedUrl = stored.url;
    } else {
      // Dev-only fallback (no Blob token locally): serve the signed bytes from public/.
      // Production always sets BLOB_READ_WRITE_TOKEN, so this branch never runs there.
      const { mkdir, writeFile } = await import("node:fs/promises");
      const { join } = await import("node:path");
      const dir = join(process.cwd(), "public", "signed");
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, `${doc.verificationCode}.pdf`), finalBytes);
      storedUrl = `/signed/${doc.verificationCode}.pdf`;
    }

    const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
    const result = await withAudit(
      { action: "signature.create", entityType: "DigitalSignature", roles: ["ADMIN", "REGISTRAR"] },
      async (tx) => {
        const row = await tx.digitalSignature.create({
          data: {
            documentKind: "GENERATED_DOCUMENT",
            documentId: doc.id,
            signerId: actor.id,
            signerRole: actor.role,
            signatureMethod: "ED25519",
            publicKeyJwkJson: key.publicJwk as never,
            signatureValue,
            documentHash,
            chainAnchor: key.kid,
            verificationUrl: `${base}/verify-doc/${doc.verificationCode}`,
          },
          select: { id: true },
        });
        await tx.generatedDocument.update({ where: { id: doc.id }, data: { pdfBlobUrl: storedUrl } });
        return { entityId: row.id, value: { signatureId: row.id, documentHash } };
      },
    );
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function revokeSignature(signatureId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireRole("ADMIN");
    const parsed = reason.trim();
    if (!parsed) throw new Error("A revocation reason is required.");
    const before = await prisma.digitalSignature.findUniqueOrThrow({ where: { id: signatureId } });
    await withAudit(
      { action: "signature.revoke", entityType: "DigitalSignature", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.digitalSignature.update({ where: { id: signatureId }, data: { revokedAt: new Date(), revokeReason: parsed } });
        return { entityId: signatureId, value: { id: signatureId } };
      },
    );
    return { ok: true, data: { id: signatureId } };
  } catch (err) {
    return fail(err);
  }
}

export { fetchPdfBytes };
