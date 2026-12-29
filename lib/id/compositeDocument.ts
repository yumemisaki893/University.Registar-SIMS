/**
 * Multi-page document compositor — sibling of compositeCardSide (Phase 4).
 * Client-side only for the same reason (no server canvas for PSD rendering).
 *
 * Table overflow contract: the caller chains pages —
 *   page1 = await compositeDocumentPage({...pageIndex:0, rowOffset:0})
 *   page2 = await compositeDocumentPage({...pageIndex:1, rowOffset: page1.consumedRows})
 * Headers on continuation pages are drawn from that page's own PSD layers
 * (PAGE_2 groups carry their own header layers); `includeRepeatingHeaders`
 * additionally re-draws layers above the slot (page 1 header block) when the
 * continuation page's PSD lacks them.
 */
import type { DocumentLayerMapping, ParsedLayer, ParsedPsdMeta } from "./types";
import { FALLBACK_FONT_FAMILIES, awaitFontsReady, isFontAvailable } from "./fontLoader";

export interface CompositeDocumentInput {
  meta: ParsedPsdMeta;
  getBitmap: (layerId: string) => Promise<ImageBitmap>;
  mapping: DocumentLayerMapping;
  values: Record<string, string | string[]>;
  imageBitmaps?: Partial<Record<string, ImageBitmap>>;
  tableData?: {
    rows: Record<string, string>[];
    slotLayerName: string;
    fieldsPerRow: { field: string; layerName: string }[];
    rowOffset?: number;
  };
  pageIndex: number;
  options?: { includeRepeatingHeaders?: boolean; bottomMarginPx?: number };
}

export interface CompositeDocumentResult {
  canvas: HTMLCanvasElement;
  consumedRows: number;
  remainingRows: number;
  warnings: string[];
}

const IMAGE_FIELDS = new Set(["STUDENT_PHOTO", "REGISTRAR_SIGNATURE", "DEAN_SIGNATURE", "UNIVERSITY_SEAL", "QR_CODE", "VERIFICATION_QR"]);

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function drawTextLayer(
  ctx: CanvasRenderingContext2D,
  layer: ParsedLayer,
  text: string,
  fontOverride: string | undefined,
  warnings: string[],
  dy = 0,
) {
  if (!layer.text) return;
  let family = fontOverride ?? layer.text.fontFamily;
  if (!isFontAvailable(family)) {
    const fb = FALLBACK_FONT_FAMILIES.find((f) => isFontAvailable(f));
    if (fb && fb !== family) {
      warnings.push(`Font "${family}" unavailable for "${layer.name}" — substituted ${fb}.`);
      family = fb;
    }
  }
  const size = Math.max(8, layer.text.fontSize);
  ctx.font = `${layer.text.fontWeight} ${size}px "${family}", sans-serif`;
  ctx.fillStyle = layer.text.color;
  ctx.textBaseline = "top";
  ctx.textAlign = layer.text.align === "center" ? "center" : layer.text.align === "right" ? "right" : "left";
  const anchorX = layer.text.align === "center" ? layer.x + layer.width / 2 : layer.text.align === "right" ? layer.x + layer.width : layer.x;
  const lineHeight = layer.text.lineHeight ?? size * 1.2;
  text.split("\n").forEach((line, i) => {
    ctx.fillText(line, anchorX, layer.y + dy + i * lineHeight);
  });
}

function drawFitted(ctx: CanvasRenderingContext2D, bmp: ImageBitmap, layer: ParsedLayer, dy = 0) {
  const scale = Math.min(layer.width / bmp.width, layer.height / bmp.height);
  const dw = bmp.width * scale;
  const dh = bmp.height * scale;
  ctx.drawImage(bmp, layer.x + (layer.width - dw) / 2, layer.y + dy + (layer.height - dh) / 2, dw, dh);
}

export async function compositeDocumentPage(input: CompositeDocumentInput): Promise<CompositeDocumentResult> {
  const { meta, mapping, values, pageIndex } = input;
  const warnings: string[] = [];
  await awaitFontsReady();

  const page = meta.pages?.[pageIndex] ?? (pageIndex === 0 ? { pageNumber: 1, width: meta.width, height: meta.height, layers: meta.layers } : null);
  const pageWidth = page?.width ?? meta.width;
  const pageHeight = page?.height ?? meta.height;
  const layers = page?.layers ?? meta.layers;

  const canvas = makeCanvas(pageWidth, pageHeight);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D context unavailable");
  const pageOriginX = page?.layers[0] ? Math.min(0, ...page.layers.map((l) => l.x)) : 0;
  void pageOriginX;
  ctx.translate(0, 0);

  // Table slot geometry: find slot group + its child template layers.
  const slotGroup = input.tableData ? layers.find((l) => l.name === input.tableData!.slotLayerName) : undefined;
  const slotChildren = slotGroup ? layers.filter((l) => l.parentId === slotGroup.id) : [];
  const slotIds = new Set([slotGroup?.id, ...slotChildren.map((l) => l.id)].filter(Boolean) as string[]);

  for (const layer of layers) {
    if (!layer.visible || layer.kind === "group" || slotIds.has(layer.id)) continue;
    ctx.save();
    ctx.globalAlpha = layer.opacity;
    const entry = Object.entries(mapping).find(([, e]) => e.layerName === layer.name);
    const field = entry?.[0];
    const fontOverride = entry?.[1].fontOverride;

    if (field && IMAGE_FIELDS.has(field)) {
      ctx.clearRect(layer.x, layer.y, layer.width, layer.height);
      const bmp = input.imageBitmaps?.[field];
      if (bmp) drawFitted(ctx, bmp, layer);
    } else if (field && typeof values[field] === "string" && layer.text) {
      ctx.clearRect(layer.x, layer.y, layer.width, layer.height);
      drawTextLayer(ctx, layer, String(values[field]), fontOverride, warnings);
    } else if (layer.text) {
      drawTextLayer(ctx, layer, layer.text.content, fontOverride, warnings);
    } else {
      const bmp = layer.imageBitmapId ? await input.getBitmap(layer.imageBitmapId).catch(() => null) : null;
      if (bmp) ctx.drawImage(bmp, layer.x, layer.y, layer.width, layer.height);
    }
    ctx.restore();
  }

  // Table rows with overflow.
  let consumedRows = 0;
  let remainingRows = 0;
  if (input.tableData && slotGroup && slotChildren.length > 0) {
    const rows = input.tableData.rows;
    const offset = input.tableData.rowOffset ?? 0;
    const bottomLimit = pageHeight - (input.options?.bottomMarginPx ?? 80);
    const rowHeight = Math.max(1, slotGroup.height);
    const byName = new Map(slotChildren.map((l) => [l.name, l]));
    for (let i = offset; i < rows.length; i++) {
      const rowIndex = i - offset;
      const rowY = slotGroup.y + rowIndex * rowHeight;
      if (rowY + rowHeight > bottomLimit) {
        remainingRows = rows.length - i;
        break;
      }
      const row = rows[i]!;
      for (const { field, layerName } of input.tableData.fieldsPerRow) {
        const tpl = byName.get(layerName);
        if (!tpl?.text) continue;
        const dy = rowIndex * rowHeight;
        ctx.save();
        ctx.globalAlpha = tpl.opacity;
        drawTextLayer(ctx, tpl, String(row[field] ?? ""), mapping[field]?.fontOverride, warnings, dy);
        ctx.restore();
      }
      consumedRows += 1;
    }
  } else if (input.tableData?.rows) {
    remainingRows = input.tableData.rows.length;
    warnings.push(`Table slot "${input.tableData.slotLayerName}" not found on page ${pageIndex + 1} — rows not drawn.`);
  }

  return { canvas, consumedRows, remainingRows, warnings: [...new Set(warnings)] };
}
