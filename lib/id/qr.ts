import QRCode from "qrcode";
import jsQR from "jsqr";

/**
 * Student QR payloads:
 *  - v1 (Phase 4): `{ v: 1, sid }` — legacy, verifiers answer "regenerate".
 *  - v2 (Phase 5): `{ v: 2, sid, t: publicVerifyToken }` — BREAKING change by design:
 *    v2 binds the QR to the per-student secret token so copied sid alone is useless.
 *    Migration path: regenerate IDs (new QRs are v2); v1 scans get a friendly
 *    "regenerate your ID" outcome from verifyPublic.
 */
export function studentQrPayload(studentId: string, token?: string | null): string {
  return token ? JSON.stringify({ v: 2, sid: studentId, t: token }) : JSON.stringify({ v: 1, sid: studentId });
}

/** Renders the student QR to an ImageBitmap (browser). */
export async function generateStudentQr(studentId: string, token?: string | null): Promise<ImageBitmap> {
  const dataUrl = await QRCode.toDataURL(studentQrPayload(studentId, token), {
    margin: 1,
    errorCorrectionLevel: "M",
    width: 512,
  });
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return createImageBitmap(blob);
}

export type DecodedStudentQr = { v: 1; sid: string } | { v: 2; sid: string; t: string };

/** Document verification QR: encodes the public verify-doc URL for the code. */
export async function generateDocumentQr(code: string, baseUrl: string): Promise<ImageBitmap> {
  const url = `${baseUrl.replace(/\/$/, "")}/verify-doc/${code}`;
  const dataUrl = await QRCode.toDataURL(url, { margin: 1, errorCorrectionLevel: "M", width: 512 });
  const res = await fetch(dataUrl);
  return createImageBitmap(await res.blob());
}

/** Offline verifier: decode a QR data URL → payload (v1 or v2) or null. */
export async function decodeStudentQr(dataUrl: string): Promise<DecodedStudentQr | null> {
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("QR image failed to load"));
      img.src = dataUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const code = jsQR(imageData.data, imageData.width, imageData.height);
    if (!code) return null;
    const parsed = JSON.parse(code.data) as { v: number; sid: string; t?: string };
    if (typeof parsed.sid !== "string") return null;
    if (parsed.v === 1) return { v: 1, sid: parsed.sid };
    if (parsed.v === 2 && typeof parsed.t === "string") return { v: 2, sid: parsed.sid, t: parsed.t };
    return null;
  } catch {
    return null;
  }
}
