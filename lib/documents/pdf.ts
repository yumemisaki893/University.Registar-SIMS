import { PDFDocument } from "pdf-lib";

/**
 * Server-side PDF merge ONLY (page PNGs → A4 PDF). PSD parsing/compositing never
 * happens server-side (Phase 4 rationale); this just embeds finished PNG bytes.
 * A4 at 300dpi ≈ 2480×3508px → 595×842pt.
 */
export async function buildPdfFromPngs(pngBytesList: Uint8Array[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (const bytes of pngBytesList) {
    const img = await doc.embedPng(bytes);
    const page = doc.addPage([595, 842]);
    page.drawImage(img, { x: 0, y: 0, width: 595, height: 842 });
  }
  return doc.save();
}
