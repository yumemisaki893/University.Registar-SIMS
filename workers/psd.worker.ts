/// <reference lib="webworker" />
import { readPsd } from "ag-psd";
import type {
  ParsedLayer,
  ParsedPsdMeta,
  PsdWorkerRequest,
  PsdWorkerResponse,
} from "../lib/id/types";

/**
 * PSD parsing worker (ag-psd + OffscreenCanvas).
 * Protocol: lib/id/types.ts (PsdWorkerRequest/Response).
 * Bitmaps are cached in-worker keyed by stable layer id and transferred on request.
 */

const MAX_PSD_BYTES = 50 * 1024 * 1024;
const bitmapCache = new Map<string, ImageBitmap>();

type RawLayer = {
  name?: string;
  left?: number;
  top?: number;
  width?: number;
  height?: number;
  opacity?: number;
  blendMode?: string;
  hidden?: boolean;
  id?: number | string;
  children?: RawLayer[];
  text?: {
    text?: string;
    style?: {
      font?: string;
      fontSize?: number;
      fillColor?: { r?: number; g?: number; b?: number; a?: number };
      justification?: string[];
      leading?: number;
      tracking?: number;
    };
  };
  imageData?: { width: number; height: number; data: Uint8ClampedArray<ArrayBuffer> };
  canvas?: OffscreenCanvas | HTMLCanvasElement;
  smartObject?: unknown;
};

function stableIds(root: RawLayer[]): Map<RawLayer, string> {
  const nameCounts = new Map<string, number>();
  const walkNames = (layers: RawLayer[]) => {
    for (const l of layers) {
      if (l.name) nameCounts.set(l.name, (nameCounts.get(l.name) ?? 0) + 1);
      if (l.children) walkNames(l.children);
    }
  };
  walkNames(root);
  const ids = new Map<RawLayer, string>();
  const walk = (layers: RawLayer[], pathPrefix: string) => {
    layers.forEach((l, i) => {
      const name = l.name ?? `layer-${i}`;
      const path = pathPrefix ? `${pathPrefix}/${name}` : name;
      const uniqueName = l.name && nameCounts.get(l.name) === 1;
      ids.set(l, uniqueName ? l.name! : l.id !== undefined ? `${path}#${l.id}` : path);
      if (l.children) walk(l.children, path);
    });
  };
  walk(root, "");
  return ids;
}

function normalizeFont(font: string | undefined): { family: string; weight: string } {
  if (!font) return { family: "Inter", weight: "400" };
  const weight = /bold/i.test(font) ? "700" : /light/i.test(font) ? "300" : /medium/i.test(font) ? "500" : "400";
  const family = font
    .replace(/[- ](Bold|Regular|Light|Italic|Medium|Black|MT|PSMT).*$/i, "")
    .trim();
  return { family: family || "Inter", weight };
}

function toHexColor(c?: { r?: number; g?: number; b?: number }): string {
  if (!c) return "#000000";
  const p = (n?: number) => Math.max(0, Math.min(255, Math.round(n ?? 0))).toString(16).padStart(2, "0");
  return `#${p(c.r)}${p(c.g)}${p(c.b)}`;
}

function layerBitmap(layer: RawLayer): ImageBitmap | null {
  const w = Math.max(1, Math.round(layer.width ?? layer.canvas?.width ?? layer.imageData?.width ?? 0));
  const h = Math.max(1, Math.round(layer.height ?? layer.canvas?.height ?? layer.imageData?.height ?? 0));
  if (w <= 1 || h <= 1) return null;
  try {
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    if (layer.canvas) {
      ctx.drawImage(layer.canvas as CanvasImageSource, 0, 0, w, h);
    } else if (layer.imageData) {
      ctx.putImageData(new ImageData(layer.imageData.data, layer.imageData.width, layer.imageData.height), 0, 0);
    } else {
      return null;
    }
    return canvas.transferToImageBitmap();
  } catch {
    return null;
  }
}

async function canvasToDataUrl(canvas: OffscreenCanvas): Promise<string> {
  const blob = await canvas.convertToBlob({ type: "image/png" });
  const buf = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < buf.length; i += CHUNK) {
    binary += String.fromCharCode(...buf.subarray(i, i + CHUNK));
  }
  return `data:image/png;base64,${btoa(binary)}`;
}

async function parsePsd(file: File): Promise<ParsedPsdMeta> {
  if (file.size > MAX_PSD_BYTES) {
    throw new Error(`PSD is ${(file.size / 1024 / 1024).toFixed(1)} MB — maximum is 50 MB.`);
  }
  const buffer = await file.arrayBuffer();
  const psd = readPsd(buffer, {
    useImageData: true,
    skipLayerImageData: false,
    skipCompositeImageData: false,
    skipThumbnail: false,
  }) as unknown as RawLayer & { width: number; height: number; canvas?: OffscreenCanvas; imageData?: { width: number; height: number; data: Uint8ClampedArray<ArrayBuffer> } };

  const warnings: string[] = [];
  const ids = stableIds(psd.children ?? []);
  const flat: ParsedLayer[] = [];

  const walk = (layers: RawLayer[], offsetX: number, offsetY: number, ancestorsVisible: boolean, parentId?: string) => {
    // ag-psd lists children top-first; reverse for bottom → top z-order.
    for (const layer of [...layers].reverse()) {
      const id = ids.get(layer) ?? (layer.name ?? "layer");
      const x = Math.round((layer.left ?? 0) + offsetX);
      const y = Math.round((layer.top ?? 0) + offsetY);
      const width = Math.round(layer.width ?? 0);
      const height = Math.round(layer.height ?? 0);
      const visible = ancestorsVisible && !layer.hidden;
      const opacity = typeof layer.opacity === "number" ? layer.opacity / 255 : 1;

      let kind: ParsedLayer["kind"] = "shape";
      if (layer.children) kind = "group";
      else if (layer.text) kind = "text";
      else if (layer.smartObject) kind = "smartobject";
      else if (layer.imageData || layer.canvas) kind = "image";

      const parsed: ParsedLayer = {
        id,
        ...(parentId ? { parentId } : {}),
        name: layer.name ?? id,
        kind,
        visible,
        x,
        y,
        width,
        height,
        opacity,
        blendMode: layer.blendMode ?? "normal",
      };

      if (kind === "text" && layer.text) {
        const style = layer.text.style;
        const { family, weight } = normalizeFont(style?.font);
        const alignRaw = style?.justification?.[0];
        parsed.text = {
          content: layer.text.text ?? "",
          fontFamily: family,
          fontSize: style?.fontSize ?? 16,
          fontWeight: weight,
          color: toHexColor(style?.fillColor),
          align: alignRaw === "center" ? "center" : alignRaw === "right" ? "right" : "left",
          ...(style?.leading ? { lineHeight: style.leading } : {}),
          ...(style?.tracking ? { letterSpacing: style.tracking } : {}),
        };
      }

      if (kind !== "group") {
        const bitmap = layerBitmap(layer);
        if (bitmap) {
          bitmapCache.set(id, bitmap);
          parsed.imageBitmapId = id;
        } else if (kind === "image" || kind === "smartobject") {
          warnings.push(`Layer "${parsed.name}" (${kind}) has no raster data — smart objects render from their last-rendered preview only.`);
        } else if (kind === "shape") {
          warnings.push(`Layer "${parsed.name}" (shape/vector) has no bitmap — it will be skipped in composites.`);
        }
        flat.push(parsed);
      } else {
        flat.push(parsed);
        walk(layer.children ?? [], x, y, visible, id);
      }
    }
  };
  walk(psd.children ?? [], 0, 0, true);

  // Flattened composite preview.
  let previewDataUrl = "";
  try {
    const preview = new OffscreenCanvas(psd.width, psd.height);
    const ctx = preview.getContext("2d");
    if (!ctx) throw new Error("No 2D context");
    if (psd.canvas) {
      ctx.drawImage(psd.canvas as CanvasImageSource, 0, 0);
    } else if (psd.imageData) {
      ctx.putImageData(new ImageData(psd.imageData.data, psd.imageData.width, psd.imageData.height), 0, 0);
    } else {
      for (const l of flat) {
        if (!l.visible || !l.imageBitmapId) continue;
        const bmp = bitmapCache.get(l.imageBitmapId);
        if (bmp) {
          ctx.globalAlpha = l.opacity;
          ctx.drawImage(bmp, l.x, l.y);
        }
      }
      ctx.globalAlpha = 1;
    }
    previewDataUrl = await canvasToDataUrl(preview);
  } catch (err) {
    warnings.push(`Composite preview failed: ${err instanceof Error ? err.message : String(err)}`);
  }

  // Phase 6 PAGE mode: top-level groups matching /^PAGE_(\d+)$/i are pages.
  const pageGroups = (psd.children ?? [])
    .map((layer, idx) => {
      const m = /^PAGE_(\d+)$/i.exec(layer.name ?? "");
      return m ? { layer, idx, pageNumber: Number(m[1]) } : null;
    })
    .filter((x): x is { layer: RawLayer; idx: number; pageNumber: number } => x !== null)
    .sort((a, b) => a.pageNumber - b.pageNumber);
  const pages = pageGroups.length > 0
    ? pageGroups.map(({ layer, pageNumber }) => {
        const groupId = ids.get(layer);
        const children = flat.filter((l) => l.parentId === groupId);
        return {
          pageNumber,
          width: Math.round(layer.width ?? psd.width),
          height: Math.round(layer.height ?? psd.height),
          layers: children,
        };
      })
    : undefined;

  return {
    width: psd.width,
    height: psd.height,
    layerCount: flat.length,
    layers: flat,
    previewDataUrl,
    warnings,
    mode: pages ? "page" : "card",
    ...(pages ? { pages } : {}),
  };
}

function disposeCache() {
  for (const bmp of bitmapCache.values()) {
    try {
      bmp.close();
    } catch {
      /* already closed */
    }
  }
  bitmapCache.clear();
}

self.onmessage = async (event: MessageEvent<PsdWorkerRequest>) => {
  const msg = event.data;
  const post = (data: PsdWorkerResponse) => self.postMessage(data);
  try {
    switch (msg.type) {
      case "ping":
        post({ type: "pong", id: msg.id });
        break;
      case "parse": {
        const meta = await parsePsd(msg.file);
        post({ type: "parsed", id: msg.id, meta });
        break;
      }
      case "getBitmap": {
        const bitmap = bitmapCache.get(msg.layerId);
        if (!bitmap) throw new Error(`No cached bitmap for layer "${msg.layerId}". Re-parse the PSD first.`);
        // Transfer a clone so the cache copy stays usable for later compositing.
        const clone = await createImageBitmap(bitmap);
        (self as unknown as { postMessage: (m: unknown, o?: { transfer?: Transferable[] }) => void }).postMessage(
          { type: "bitmap", id: msg.id, layerId: msg.layerId, bitmap: clone },
          { transfer: [clone] },
        );
        break;
      }
      case "dispose":
        disposeCache();
        post({ type: "disposed", id: msg.id });
        break;
      default:
        post({ type: "error", message: "Unknown message type" });
    }
  } catch (err) {
    post({
      type: "error",
      id: (msg as { id?: string }).id,
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
  }
};

export {};
