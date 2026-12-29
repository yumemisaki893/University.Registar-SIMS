/**
 * Client-side card compositor.
 *
 * WHY CLIENT-SIDE ONLY: Vercel's serverless Node runtime has no reliable native
 * canvas binding for PSD rendering (node-canvas native deps are brittle in
 * Fluid Compute and multiply cold-start/size), and ag-psd needs browser canvas
 * APIs. The browser already holds the parsed PSD bitmaps in the worker, so
 * compositing there is both faster and the only portable option. The server
 * only stores the resulting PNGs (see lib/blob/uploads.ts) and never parses PSDs.
 */
import type { CardGeometry, LayerMapping, LayerMappingField, ParsedLayer, ParsedPsdMeta } from "./types";
import { FALLBACK_FONT_FAMILIES, awaitFontsReady, isFontAvailable } from "./fontLoader";

export interface CompositeInput {
  meta: ParsedPsdMeta;
  getBitmap: (layerId: string) => Promise<ImageBitmap>;
  mapping: LayerMapping;
  values: Record<string, string>;
  photoBitmap?: ImageBitmap;
  qrBitmap?: ImageBitmap;
  signatureBitmap?: ImageBitmap;
  /** Flattened PSD preview bitmap. When provided, unmapped layers are taken from
   *  the preview (enables IndexedDB meta-cache hits without re-parsing bitmaps). */
  previewBitmap?: ImageBitmap;
  side: "front" | "back";
  cardGeometry: CardGeometry;
  layoutMode: "CARD_ONLY" | "MOCKUP";
  cardMaskLayerName?: string | null;
}

export interface CompositeResult {
  canvas: HTMLCanvasElement;
  warnings: string[];
}

const TEXT_BLEND_OK = new Set(["normal", "multiply", "screen", "overlay"]);

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function applyRoundedMask(ctx: CanvasRenderingContext2D, w: number, h: number, r: number) {
  ctx.save();
  ctx.globalCompositeOperation = "destination-in";
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, Math.min(r, w / 2, h / 2));
  ctx.fill();
  ctx.restore();
}

async function drawFittedImage(
  ctx: CanvasRenderingContext2D,
  bmp: ImageBitmap,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  // object-fit: contain (letterbox, never distort)
  const scale = Math.min(w / bmp.width, h / bmp.height);
  const dw = bmp.width * scale;
  const dh = bmp.height * scale;
  ctx.drawImage(bmp, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let line = words[0]!;
    for (const word of words.slice(1)) {
      const trial = `${line} ${word}`;
      if (ctx.measureText(trial).width <= maxWidth) line = trial;
      else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
}

export async function compositeCardSide(input: CompositeInput): Promise<CompositeResult> {
  const { meta, mapping, values, side, cardGeometry, layoutMode } = input;
  const warnings: string[] = [];
  await awaitFontsReady();

  // Determine crop rect.
  let crop = { x: 0, y: 0, width: meta.width, height: meta.height };
  if (layoutMode === "MOCKUP" && input.cardMaskLayerName) {
    const mask = meta.layers.find((l) => l.name === input.cardMaskLayerName);
    if (mask) crop = { x: mask.x, y: mask.y, width: mask.width, height: mask.height };
    else warnings.push(`Mask layer "${input.cardMaskLayerName}" not found — using full canvas.`);
  }

  const canvas = makeCanvas(crop.width, crop.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D context unavailable");

  // Map field → layer name for this side. Back side uses layers prefixed "back/"
  // when present; otherwise the back has no distinct layers (caller passes null).
  const fieldByLayerName = new Map<string, { field: LayerMappingField; fontOverride?: string }>();
  for (const [field, entry] of Object.entries(mapping) as [LayerMappingField, { layerName: string; fontOverride?: string }?][]) {
    if (!entry?.layerName) continue;
    const name = side === "back" && !entry.layerName.startsWith("back/") ? entry.layerName : entry.layerName;
    fieldByLayerName.set(name, { field, fontOverride: entry.fontOverride });
  }

  if (input.previewBitmap) {
    ctx.drawImage(input.previewBitmap, -crop.x, -crop.y);
  }

  const bitmapCache = new Map<string, ImageBitmap>();
  const getBmp = async (layer: ParsedLayer) => {
    if (!layer.imageBitmapId) return null;
    const cached = bitmapCache.get(layer.imageBitmapId);
    if (cached) return cached;
    const bmp = await input.getBitmap(layer.imageBitmapId).catch(() => null);
    if (bmp) bitmapCache.set(layer.imageBitmapId, bmp);
    return bmp;
  };

  for (const layer of meta.layers) {
    if (!layer.visible || layer.kind === "group") continue;
    const lx = layer.x - crop.x;
    const ly = layer.y - crop.y;
    if (lx + layer.width < 0 || ly + layer.height < 0 || lx > crop.width || ly > crop.height) continue;

    const mapped = fieldByLayerName.get(layer.name);
    ctx.save();
    ctx.globalAlpha = layer.opacity;
    if (TEXT_BLEND_OK.has(layer.blendMode.toLowerCase())) {
      ctx.globalCompositeOperation = (layer.blendMode.toLowerCase() === "normal" ? "source-over" : layer.blendMode.toLowerCase()) as GlobalCompositeOperation;
    } else if (layer.blendMode !== "normal") {
      warnings.push(`Blend mode "${layer.blendMode}" on "${layer.name}" approximated as source-over.`);
    }

    if (!mapped) {
      if (!input.previewBitmap) {
        const bmp = await getBmp(layer);
        if (bmp) ctx.drawImage(bmp, lx, ly, layer.width, layer.height);
      }
      ctx.restore();
      continue;
    }

    const value = values[mapped.field] ?? "";
    if (mapped.field === "PHOTO" || mapped.field === "QR_CODE" || mapped.field === "SIGNATURE") {
      ctx.clearRect(lx, ly, layer.width, layer.height);
      const bmp =
        mapped.field === "PHOTO" ? input.photoBitmap : mapped.field === "QR_CODE" ? input.qrBitmap : input.signatureBitmap;
      if (bmp) await drawFittedImage(ctx, bmp, lx, ly, layer.width, layer.height);
      ctx.restore();
      continue;
    }

    // Text field: clear rect, redraw replacement text.
    if (layer.text) {
      ctx.clearRect(lx, ly, layer.width, layer.height);
      let family = mapped.fontOverride ?? layer.text.fontFamily;
      if (!isFontAvailable(family)) {
        const fallback = FALLBACK_FONT_FAMILIES.find((f) => isFontAvailable(f));
        if (fallback && fallback !== family) {
          warnings.push(`Font "${family}" unavailable for "${layer.name}" — substituted ${fallback}.`);
          family = fallback;
        }
      }
      const size = Math.max(8, layer.text.fontSize);
      ctx.font = `${layer.text.fontWeight} ${size}px "${family}", sans-serif`;
      ctx.fillStyle = layer.text.color;
      ctx.textBaseline = "top";
      if (typeof layer.text.letterSpacing === "number") {
        try {
          (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${layer.text.letterSpacing}px`;
        } catch {
          /* unsupported */
        }
      }
      const lineHeight = layer.text.lineHeight ?? size * 1.2;
      const align = layer.text.align;
      ctx.textAlign = align === "center" ? "center" : align === "right" ? "right" : "left";
      const anchorX = align === "center" ? lx + layer.width / 2 : align === "right" ? lx + layer.width : lx;
      const lines = wrapLines(ctx, value, Math.max(10, layer.width));
      lines.forEach((line, i) => {
        ctx.fillText(line, anchorX, ly + i * lineHeight);
      });
    }
    ctx.restore();
  }

  applyRoundedMask(ctx, crop.width, crop.height, cardGeometry.cornerRadiusPx);
  return { canvas, warnings: [...new Set(warnings)] };
}

/** Derives CardGeometry for a template/meta + mask selection. */
export function geometryForMeta(
  meta: ParsedPsdMeta,
  layoutMode: "CARD_ONLY" | "MOCKUP",
  cardMaskLayerName?: string | null,
): CardGeometry {
  let widthPx = meta.width;
  let heightPx = meta.height;
  if (layoutMode === "MOCKUP" && cardMaskLayerName) {
    const mask = meta.layers.find((l) => l.name === cardMaskLayerName);
    if (mask) {
      widthPx = mask.width;
      heightPx = mask.height;
    }
  }
  return { widthPx, heightPx, cornerRadiusPx: 28, thicknessUnits: 0.02 };
}
