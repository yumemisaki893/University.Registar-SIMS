import "server-only";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";

/**
 * Flat pdf-lib documents for admissions (Phase 6 PSD templates optional —
 * spec rule: never build a new PSD pipeline for admissions docs).
 * Letterhead metadata comes from env; a warning is logged when no template exists.
 */
function institution(): { name: string; address: string } {
  return {
    name: process.env.INSTITUTION_NAME ?? "University Registrar",
    address: process.env.INSTITUTION_ADDRESS ?? "",
  };
}

export async function buildAdmitCardPdf(input: {
  applicantName: string;
  applicationNumber: string;
  program: string;
  examName: string;
  examDate: string;
  startTime: string;
  endTime: string;
  venue: string;
  seatNumber: string | null;
  room: string | null;
  instructions: string | null;
  verifyUrl: string;
  qrPayload: string;
}): Promise<Uint8Array> {
  const inst = institution();
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595, 842]);
  let y = 780;
  const line = (text: string, size = 12, f = font) => { page.drawText(text, { x: 50, y, size, font: f, color: rgb(0.1, 0.1, 0.1) }); y -= size + 8; };
  line(inst.name, 16, bold);
  if (inst.address) line(inst.address, 10);
  y -= 12;
  line("ENTRANCE EXAMINATION ADMIT CARD", 15, bold);
  y -= 6;
  line(`Applicant: ${input.applicantName}`);
  line(`Application No.: ${input.applicationNumber}`);
  line(`Program: ${input.program}`);
  line(`Exam: ${input.examName} — ${input.examDate} ${input.startTime}–${input.endTime}`);
  line(`Venue: ${input.venue}${input.room ? ` · Room ${input.room}` : ""}`);
  line(`Seat: ${input.seatNumber ?? "Assigned at venue"}`, 12, bold);
  if (input.instructions) { y -= 6; line("Instructions:", 12, bold); for (const l of wrap(input.instructions, 85)) line(l, 11); }
  y -= 10;
  line(`Verify / portal: ${input.verifyUrl}`, 10);
  // QR code encoding applicationId+examId payload for venue scanning.
  const qrPng = await QRCode.toDataURL(input.qrPayload, { margin: 1, width: 160 });
  const pngBytes = Buffer.from(qrPng.split(",")[1]!, "base64");
  const img = await doc.embedPng(pngBytes);
  page.drawImage(img, { x: 50, y: y - 150, width: 140, height: 140 });
  return doc.save();
}

export async function buildOfferLetterPdf(input: {
  applicantName: string;
  applicationNumber: string;
  program: string;
  applicantType: string;
  conditions: string | null;
  expiresAt: string;
  reservationFeeAmount: string | null;
  acceptUrl: string;
}): Promise<Uint8Array> {
  const inst = institution();
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595, 842]);
  let y = 780;
  const line = (text: string, size = 12, f = font) => { page.drawText(text, { x: 50, y, size, font: f, color: rgb(0.1, 0.1, 0.1) }); y -= size + 8; };
  line(inst.name, 16, bold);
  if (inst.address) line(inst.address, 10);
  y -= 16;
  line("OFFER OF ADMISSION", 16, bold);
  y -= 8;
  for (const l of wrap(`Dear ${input.applicantName},`, 85)) line(l);
  y -= 4;
  for (const l of wrap(`We are pleased to offer you admission to the ${input.program} program (${input.applicantType}) for the coming academic term. Application ref: ${input.applicationNumber}.`, 85)) line(l);
  if (input.conditions) { y -= 4; line("Conditions:", 12, bold); for (const l of wrap(input.conditions, 85)) line(l); }
  y -= 4;
  for (const l of wrap(`Please confirm your acceptance on or before ${input.expiresAt} through the applicant portal: ${input.acceptUrl}`, 85)) line(l);
  if (input.reservationFeeAmount) { y -= 4; for (const l of wrap(`A reservation fee of PHP ${input.reservationFeeAmount} is required to secure your slot.`, 85)) line(l); }
  y -= 16;
  line("Admissions Office", 12, bold);
  const qrPng = await QRCode.toDataURL(input.acceptUrl, { margin: 1, width: 160 });
  const img = await doc.embedPng(Buffer.from(qrPng.split(",")[1]!, "base64"));
  page.drawImage(img, { x: 50, y: Math.max(y - 160, 60), width: 140, height: 140 });
  return doc.save();
}

export async function buildFlatPdf(title: string, lines: string[]): Promise<Uint8Array> {
  const inst = institution();
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595, 842]);
  let y = 780;
  const line = (text: string, size = 12, f = font) => {
    if (y < 60) return;
    page.drawText(text, { x: 50, y, size, font: f, color: rgb(0.1, 0.1, 0.1) }); y -= size + 8;
  };
  line(inst.name, 16, bold);
  if (inst.address) line(inst.address, 10);
  y -= 14;
  line(title, 15, bold);
  y -= 6;
  for (const l of lines) for (const w of wrap(l, 85)) line(w);
  return doc.save();
}

function wrap(text: string, width: number): string[] {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > width) { out.push(cur.trim()); cur = w; }
    else cur += " " + w;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
