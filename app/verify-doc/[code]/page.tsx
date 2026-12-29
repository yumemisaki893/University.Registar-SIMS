import { Suspense } from "react";
import { createHash, createPublicKey, verify as cryptoVerify } from "node:crypto";
import { Badge } from "@/components/ui/badge";
import { verifyDocumentPublic } from "@/lib/verify/doc";
import { getSignatureForDocument } from "@/lib/signatures/verify";
import { fetchPdfBytes } from "@/lib/signatures/sign";
import { verifyMultiSignature } from "@/lib/signatures/multi";
import { prisma } from "@/lib/prisma";

async function VerifyDocPageContent({ params }: PageProps<"/verify-doc/[code]">) {
  const { code } = await params;
  const result = await verifyDocumentPublic(code);
  const docRow = await prisma.generatedDocument.findUnique({ where: { verificationCode: code }, select: { id: true } }).catch(() => null);
  const signature = docRow ? await getSignatureForDocument(docRow.id).catch(() => null) : null;
  // Phase 16: threshold multi-signature status for this document, when present.
  const multiSig = docRow ? await verifyMultiSignature(docRow.id).catch(() => null) : null;
  const multiSigSigners = multiSig && docRow
    ? await Promise.all(multiSig.signers.map(async (s) => {
        const u = await prisma.user.findUnique({ where: { id: s.signerId }, select: { name: true, email: true } }).catch(() => null);
        return { ...s, name: u?.name ?? u?.email ?? s.signerId };
      }))
    : [];

  // Phase 14: CPD certificates (CE learners may have no degree Student / GeneratedDocument).
  const cpdCert = !docRow
    ? await prisma.cPDCertificate.findUnique({
        where: { verificationCode: code },
        include: {
          ceStudent: { select: { firstName: true, lastName: true, ceStudentNumber: true } },
        },
      }).catch(() => null)
    : null;
  let cpdSignatureValid = false;
  let cpdSignedAt: string | null = null;
  if (cpdCert) {
    const sig = await prisma.digitalSignature.findFirst({
      where: { documentId: cpdCert.id, documentKind: "CERTIFICATE" },
      orderBy: { signedAt: "desc" },
    }).catch(() => null);
    if (sig) {
      cpdSignedAt = sig.signedAt.toISOString();
      try {
        const bytes = await fetchPdfBytes(cpdCert.certificateBlobUrl);
        const recomputed = createHash("sha256").update(bytes).digest("hex");
        const pub = createPublicKey({ key: sig.publicKeyJwkJson as never, format: "jwk" });
        cpdSignatureValid = recomputed === sig.documentHash && cryptoVerify(null, Buffer.from(sig.documentHash, "hex"), pub, Buffer.from(sig.signatureValue, "base64")) && !sig.revokedAt;
      } catch { cpdSignatureValid = false; }
    }
  }

  const cpdProgramTitle = cpdCert
    ? await prisma.continuingEducationProgram.findUnique({ where: { id: cpdCert.programId }, select: { title: true } }).then((p) => p?.title ?? "CPD Program").catch(() => "CPD Program")
    : null;

  return (
    <main className="mx-auto max-w-md space-y-4 p-4 py-10">
      <h1 className="text-2xl font-semibold">Document Verification</h1>
      {cpdCert && (
        <div className="space-y-3">
          <div role="status" className={`rounded-md border p-3 text-sm ${!cpdCert.revokedAt && cpdSignatureValid ? "border-green-300 bg-green-50 dark:border-green-800 dark:bg-green-950" : "border-destructive/40 bg-destructive/5"}`}>
            <p className="font-semibold">
              {cpdCert.revokedAt ? "REVOKED" : cpdSignatureValid ? "This CPD certificate is valid" : "Signature could not be verified"}
            </p>
            <p className="mt-1">Certificate {cpdCert.certificateNumber} · {cpdProgramTitle} · {Number(cpdCert.totalUnits)} CPD units ({cpdCert.prcProfession})</p>
            <p>Recipient: {cpdCert.ceStudent.lastName}, {cpdCert.ceStudent.firstName?.[0] ?? ""}. ({cpdCert.ceStudent.ceStudentNumber})</p>
            <p>Issued {cpdCert.issuedAt.toISOString().slice(0, 10)}{cpdSignedAt ? ` · Cryptographically signed ${cpdSignedAt.slice(0, 19).replace("T", " ")}` : ""}</p>
            {cpdCert.revokedAt && <p>Revoked {cpdCert.revokedAt.toISOString().slice(0, 10)}{cpdCert.revocationReason ? `: ${cpdCert.revocationReason}` : ""}</p>}
          </div>
        </div>
      )}
      {!cpdCert && (
      <div
        role="status"
        className={`rounded-md border p-3 text-sm ${result.valid ? "border-green-300 bg-green-50 dark:border-green-800 dark:bg-green-950" : "border-destructive/40 bg-destructive/5"}`}
      >
        <p className="font-semibold">
          {result.valid ? "This document is valid" : result.reason === "revoked" ? "REVOKED" : "This document is not valid"}
        </p>
        {result.reason === "revoked" && (
          <p className="mt-1 text-muted-foreground">
            Revoked {result.revokedAt?.slice(0, 10)}{result.revokeReason ? `: ${result.revokeReason}` : ""}
          </p>
        )}
        {result.reason === "rate_limited" && <p className="mt-1 text-muted-foreground">Too many attempts. Retry in {result.retryAfterSeconds ?? 60}s.</p>}
        {result.reason === "not_found" && <p className="mt-1 text-muted-foreground">No document with this code was found.</p>}
      </div>
      )}

      {(result.valid || result.reason === "revoked") && (
        <div className="space-y-3 rounded-md border p-4">
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between"><dt className="text-muted-foreground">Document</dt><dd><Badge>{result.kind?.replace(/_/g, " ")}</Badge></dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Recipient</dt><dd>{result.recipientMasked}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Program</dt><dd>{result.program}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Issued</dt><dd>{result.issuedAt?.slice(0, 10)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Institution</dt><dd>{result.institution}</dd></div>
          </dl>
          {signature && (
            <div className="rounded-md border p-3 text-sm" role="status">
              <p className="font-medium">
                {signature.valid ? "Cryptographically signed" : "Signature invalid or revoked"}
                {signature.revoked ? " (revoked)" : ""}
              </p>
              <p className="text-muted-foreground">
                Signed by {signature.signer} ({signature.signerRole}) at {signature.signedAt?.slice(0, 19).replace("T", " ")} · kid {signature.kid}
              </p>
              <p className="mt-1 font-mono text-[11px] break-all text-muted-foreground">SHA-256 {signature.documentHash}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Verify offline with the JWKS at <a className="underline" href="/.well-known/institution-keys.json">/.well-known/institution-keys.json</a> and the signature proof downloaded below.
              </p>
              <a
                className="mt-2 inline-flex h-8 items-center rounded-md border px-3 text-xs font-medium"
                href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify({ signatureId: signature.signatureId, documentHash: signature.documentHash, recomputedHash: signature.recomputedHash, signedAt: signature.signedAt, signer: signature.signer, signerRole: signature.signerRole, kid: signature.kid, valid: signature.valid }, null, 2))}`}
                download={`signature-${code}.json`}
              >
                Download signature proof
              </a>
            </div>
          )}
          {multiSig && multiSig.threshold !== null && (
            <div className="rounded-md border p-3 text-sm" role="status">
              <p className="font-medium">
                {multiSig.valid
                  ? `Threshold-signed by ${multiSig.count} of ${multiSig.threshold} required signers`
                  : `Multi-signing in progress: ${multiSig.count}/${multiSig.threshold} valid signatures`}
              </p>
              <ul className="mt-1 space-y-0.5 text-muted-foreground">
                {multiSigSigners.map((s, i) => (
                  <li key={i}>{s.name} ({s.signerRole}) — {s.signedAt.slice(0, 19).replace("T", " ")} · {s.valid ? "signature valid" : "signature INVALID"}</li>
                ))}
              </ul>
              <p className="mt-1 text-xs">Each signature is independently verifiable against the JWKS; the full signature set is also embedded in the PDF.</p>
            </div>
          )}
          {result.valid && result.firstPageUrl && (
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={result.firstPageUrl} alt="Document first page preview" className="w-full rounded border" />
              <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span className="-rotate-12 text-2xl font-bold uppercase text-muted-foreground/40">Preview</span>
              </span>
              <p className="mt-1 text-xs text-muted-foreground">First-page preview only (watermarked). Full documents are available to the owner via My Documents.</p>
            </div>
          )}
        </div>
      )}
      <p className="text-xs text-muted-foreground">Attempts remaining this minute: {result.attemptsRemaining}</p>
    </main>
  );
}

export default function VerifyDocPage(props: Parameters<typeof VerifyDocPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <VerifyDocPageContent {...props} />
    </Suspense>
  );
}
