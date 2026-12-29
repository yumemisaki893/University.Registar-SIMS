import { createHash, randomBytes, sign as cryptoSign } from "node:crypto";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { Prisma } from "@/generated/prisma/client";
import { nextSequence, pad5 } from "@/lib/continuing/shared";
import { getActiveSigningKey } from "@/lib/signatures/keys";
import { storeFile } from "@/lib/admissions/storage";

// ---------- Certificate issuance (internal; called inside enrollment tx) ----------

async function buildCertificatePdf(lines: string[], verificationCode: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595, 842]);
  let y = 780;
  const line = (text: string, size = 12, f = font) => { page.drawText(text, { x: 50, y, size, font: f, color: rgb(0.1, 0.1, 0.1) }); y -= size + 8; };
  line(process.env.INSTITUTION_NAME ?? "University Registrar", 16, bold);
  y -= 16;
  for (const [i, text] of lines.entries()) line(text, i === 0 ? 15 : 12, i === 0 ? bold : font);
  line(`Verification code: ${verificationCode}`);
  line(`Verify at: ${(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000")}/verify-doc/${verificationCode}`);
  // Embed metadata BEFORE hashing (mirrors Phase 9 signDocument).
  const key = getActiveSigningKey();
  doc.setTitle(`CPD Certificate — ${verificationCode}`);
  doc.setAuthor("University Registrar");
  doc.setSubject(`verification:${verificationCode}`);
  doc.setKeywords([`signature-kid:${key.kid}`]);
  return doc.save();
}

/**
 * Issue + sign a CPDCertificate for a COMPLETED enrollment. Runs inside the
 * caller's transaction (file/pdf work is best-effort outside tx semantics,
 * same as other Phase 13/14 certificate paths). Returns the certificate row.
 */
export async function issueCPDCertificateInternal(
  tx: Prisma.TransactionClient,
  enrollmentId: string,
  actorId: string,
): Promise<{ id: string; certificateNumber: string; verificationCode: string }> {
  const enrollment = await tx.cPEEnrollment.findUniqueOrThrow({
    where: { id: enrollmentId },
    include: {
      ceStudent: { select: { firstName: true, lastName: true, ceStudentNumber: true } },
      offering: { include: { program: true } },
    },
  });
  const program = enrollment.offering.program;
  const year = new Date().getFullYear();
  const seq = await nextSequence(tx, `cpd-cert-${year}`);
  const certificateNumber = `CPD-CERT-${year}-${pad5(seq)}`;
  const verificationCode = randomBytes(9).toString("base64url").slice(0, 12);
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const learnerName = `${enrollment.ceStudent.lastName}, ${enrollment.ceStudent.firstName}`;
  const pdfBytes = await buildCertificatePdf([
    "CERTIFICATE OF CPD COMPLETION",
    `Awarded to ${learnerName} (${enrollment.ceStudent.ceStudentNumber})`,
    `Program: ${program.title} (${program.code})`,
    `CPD units: ${program.cpdUnits} ${program.cpdUnitType ? `(${program.cpdUnitType})` : ""}`,
    ...(program.prcProfession ? [`PRC profession: ${program.prcProfession}`] : []),
    ...(program.cpdCompetencyArea ? [`Competency area: ${program.cpdCompetencyArea}`] : []),
    `Certificate number: ${certificateNumber}`,
    `Issued: ${new Date().toISOString().slice(0, 10)}`,
  ], verificationCode);
  const documentHash = createHash("sha256").update(pdfBytes).digest("hex");
  const key = getActiveSigningKey();
  const signatureValue = cryptoSign(null, Buffer.from(documentHash, "hex"), key.privateKey).toString("base64");
  const pdfBlobUrl = await storeFile(`ce/certificates/${certificateNumber}.pdf`, pdfBytes, "application/pdf");
  const cert = await tx.cPDCertificate.create({
    data: {
      certificateNumber,
      ceStudentId: enrollment.ceStudentId,
      enrollmentId,
      programId: program.id,
      issuedById: actorId,
      totalUnits: program.cpdUnits,
      unitType: program.cpdUnitType,
      competencyArea: program.cpdCompetencyArea,
      prcProfession: program.prcProfession ?? "GENERAL",
      certificateBlobUrl: pdfBlobUrl,
      verificationCode,
      verificationUrl: `${base}/verify-doc/${verificationCode}`,
    },
    select: { id: true, certificateNumber: true, verificationCode: true },
  });
  await tx.digitalSignature.create({
    data: {
      documentKind: "CERTIFICATE",
      documentId: cert.id,
      signerId: actorId,
      signerRole: "CE_ADMINISTRATOR",
      signatureMethod: "ED25519",
      publicKeyJwkJson: key.publicJwk as never,
      signatureValue,
      documentHash,
      chainAnchor: key.kid,
      verificationUrl: `${base}/verify-doc/${verificationCode}`,
    },
  });
  return cert;
}


export { buildCertificatePdf };
