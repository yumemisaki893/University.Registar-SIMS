import type { CardGeometry } from "./types";

/**
 * Built-in mockup ID template (no PSD required), in common ID sizes.
 * Rendered at 12 px/mm. Sizes:
 * - Landscape credit card: 86 × 54 mm (3.375 × 2.125 in) — 1032 × 648 px
 * - Portrait credit card:  54 × 86 mm (2.125 × 3.375 in) — 648 × 1032 px
 * - Portrait 2×3 in:       50.8 × 76.2 mm — 610 × 914 px
 * Sample holder: Juan Dela Cruz. University name and student number are
 * intentionally blank lines — this is a layout mockup, not a filled record.
 */
export type MockupSizeId = "landscape-86x54" | "portrait-54x86" | "portrait-2x3";

export type MockupSize = {
  id: MockupSizeId;
  label: string;
  orientation: "landscape" | "portrait";
  widthMm: number;
  heightMm: number;
  widthPx: number;
  heightPx: number;
};

export const MOCKUP_SIZES: MockupSize[] = [
  { id: "landscape-86x54", label: "Landscape 86 × 54 mm", orientation: "landscape", widthMm: 86, heightMm: 54, widthPx: 1032, heightPx: 648 },
  { id: "portrait-54x86", label: "Portrait 54 × 86 mm", orientation: "portrait", widthMm: 54, heightMm: 86, widthPx: 648, heightPx: 1032 },
  { id: "portrait-2x3", label: "Portrait 2 × 3 in", orientation: "portrait", widthMm: 50.8, heightMm: 76.2, widthPx: 610, heightPx: 914 },
];

export const DEFAULT_MOCKUP_SIZE = MOCKUP_SIZES[0]!;

export function getMockupSize(id: string): MockupSize {
  return MOCKUP_SIZES.find((s) => s.id === id) ?? DEFAULT_MOCKUP_SIZE;
}

export const MOCKUP_TEMPLATE_ID = "__mockup_86x54__";
export const MOCKUP_WIDTH_PX = DEFAULT_MOCKUP_SIZE.widthPx;
export const MOCKUP_HEIGHT_PX = DEFAULT_MOCKUP_SIZE.heightPx;
export const MOCKUP_LABEL = "Mockup — blank ID template";
export const MOCKUP_SAMPLE_NAME = "JUAN DELA CRUZ";

/**
 * Detects the closest standard ID size for a PSD template's pixel dimensions
 * (by aspect ratio, within 4%). Returns null when nothing standard matches —
 * the template's own pixel size is then used as-is in the 3D viewer.
 */
export function detectStandardSize(widthPx: number, heightPx: number): MockupSize | null {
  if (!widthPx || !heightPx) return null;
  const aspect = widthPx / heightPx;
  let best: MockupSize | null = null;
  let bestDiff = Infinity;
  for (const size of MOCKUP_SIZES) {
    const diff = Math.abs(aspect - size.widthPx / size.heightPx) / (size.widthPx / size.heightPx);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = size;
    }
  }
  return bestDiff <= 0.04 ? best : null;
}

export function orientationOf(widthPx: number, heightPx: number): "Portrait" | "Landscape" | "Square" {
  if (heightPx > widthPx * 1.05) return "Portrait";
  if (widthPx > heightPx * 1.05) return "Landscape";
  return "Square";
}

export function mockupGeometry(size: MockupSize = DEFAULT_MOCKUP_SIZE): CardGeometry {
  return {
    widthPx: size.widthPx,
    heightPx: size.heightPx,
    cornerRadiusPx: 38, // ~3.2 mm standard card corner radius at 12 px/mm
    thicknessUnits: 0.02,
  };
}

const NAVY = "#1e3a5f";
const INK = "#17202b";
const MUTED = "#5b6b7c";
const LINE = "#33475f";
const LIGHT = "#eef1f5";

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function caption(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color = MUTED, size = 21) {
  ctx.font = `600 ${size}px Arial, Helvetica, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = "left";
  // Manual letter-spacing for a printed-card feel.
  let cx = x;
  for (const ch of text) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + size * 0.18;
  }
}

/** A printed blank line with a small caption above it — the mockup's only "data" for that field. */
function blankLine(
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
  width: number,
  opts: { lineColor?: string; labelColor?: string } = {},
) {
  caption(ctx, label, x, y, opts.labelColor ?? MUTED);
  ctx.strokeStyle = opts.lineColor ?? LINE;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, y + 14);
  ctx.lineTo(x + width, y + 14);
  ctx.stroke();
}

function photoPlaceholder(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  roundRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = LIGHT;
  ctx.fill();
  ctx.strokeStyle = "#c3ccd6";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.save();
  roundRect(ctx, x, y, w, h, 14);
  ctx.clip();
  ctx.fillStyle = "#b7c2d0";
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h * 0.38, w * 0.21, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x + w / 2, y + h * 1.02, w * 0.42, h * 0.34, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  caption(ctx, "PHOTO", x + 14, y + h - 16, MUTED, 18);
}

function baseCanvas(size: MockupSize): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = size.widthPx;
  canvas.height = size.heightPx;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D unavailable.");
  const grad = ctx.createLinearGradient(0, 0, size.widthPx, size.heightPx);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(1, "#e8edf3");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size.widthPx, size.heightPx);
  return [canvas, ctx];
}

function headerBand(ctx: CanvasRenderingContext2D, width: number, height: number, lineHalfWidth: number) {
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#9db8d8";
  ctx.font = "600 20px Arial, Helvetica, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("U N I V E R S I T Y   N A M E", width / 2, height * 0.38);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(width / 2 - lineHalfWidth, height * 0.72);
  ctx.lineTo(width / 2 + lineHalfWidth, height * 0.72);
  ctx.stroke();
}

function footerBand(ctx: CanvasRenderingContext2D, width: number, height: number, rightText: string) {
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, height - 54, width, 54);
  ctx.font = "600 19px Arial, Helvetica, sans-serif";
  ctx.fillStyle = "#cfe0f2";
  ctx.textAlign = "left";
  ctx.fillText("STUDENT IDENTIFICATION CARD", 56, height - 20);
  ctx.textAlign = "right";
  ctx.fillStyle = "#8fa9c9";
  ctx.fillText(rightText, width - 56, height - 20);
}

function renderLandscapeFront(size: MockupSize): HTMLCanvasElement {
  const [canvas, ctx] = baseCanvas(size);
  const W = size.widthPx;
  const H = size.heightPx;

  headerBand(ctx, W, 118, 270);
  photoPlaceholder(ctx, 56, 158, 230, 300);

  const x = 330;
  caption(ctx, "NAME", x, 196);
  ctx.font = "700 46px Arial, Helvetica, sans-serif";
  ctx.fillStyle = INK;
  ctx.textAlign = "left";
  ctx.fillText(MOCKUP_SAMPLE_NAME, x, 248);

  blankLine(ctx, "COURSE / PROGRAM", x, 312, 600);
  blankLine(ctx, "STUDENT NUMBER", x, 398, 600);
  blankLine(ctx, "YEAR LEVEL", x + 330, 398, 270);

  footerBand(ctx, W, H, "MOCKUP — NOT A VALID ID");
  return canvas;
}

function renderPortraitFront(size: MockupSize): HTMLCanvasElement {
  const [canvas, ctx] = baseCanvas(size);
  // Draw in 648×1032 design space, scaled to the exact pixel size.
  ctx.setTransform(size.widthPx / 648, 0, 0, size.heightPx / 1032, 0, 0);
  const W = 648;
  const H = 1032;

  headerBand(ctx, W, 150, 210);
  photoPlaceholder(ctx, (W - 300) / 2, 196, 300, 360);

  const x = 64;
  caption(ctx, "NAME", x, 640);
  ctx.font = "700 44px Arial, Helvetica, sans-serif";
  ctx.fillStyle = INK;
  ctx.textAlign = "left";
  ctx.fillText(MOCKUP_SAMPLE_NAME, x, 692);

  blankLine(ctx, "COURSE / PROGRAM", x, 756, 520);
  blankLine(ctx, "STUDENT NUMBER", x, 842, 520);
  blankLine(ctx, "YEAR LEVEL", x, 928, 520);

  footerBand(ctx, W, H, "MOCKUP");
  return canvas;
}

function renderLandscapeBack(size: MockupSize): HTMLCanvasElement {
  const [canvas, ctx] = baseCanvas(size);
  const W = size.widthPx;
  const H = size.heightPx;

  ctx.fillStyle = "#23272e";
  ctx.fillRect(0, 36, W, 64);

  ctx.font = "700 26px Arial, Helvetica, sans-serif";
  ctx.fillStyle = INK;
  ctx.textAlign = "left";
  ctx.fillText(MOCKUP_SAMPLE_NAME, 56, 172);

  const x = 56;
  blankLine(ctx, "UNIVERSITY NAME", x, 222, 560);
  blankLine(ctx, "STUDENT NUMBER", x + 590, 222, 386);
  blankLine(ctx, "ADDRESS", x, 316, 920);
  blankLine(ctx, "EMERGENCY CONTACT", x, 410, 560);
  blankLine(ctx, "CONTACT NUMBER", x + 590, 410, 386);

  blankLine(ctx, "SIGNATURE", x, 512, 430);
  ctx.font = "italic 600 30px Arial, Helvetica, sans-serif";
  ctx.fillStyle = MUTED;
  ctx.textAlign = "left";
  ctx.fillText("Juan Dela Cruz", x + 24, 548);

  ctx.font = "400 17px Arial, Helvetica, sans-serif";
  ctx.fillStyle = MUTED;
  ctx.textAlign = "right";
  ctx.fillText("If found, please return to the Registrar's Office.", W - 56, H - 24);
  ctx.textAlign = "left";
  ctx.fillText("MOCKUP — NOT A VALID ID", 56, H - 24);

  return canvas;
}

function renderPortraitBack(size: MockupSize): HTMLCanvasElement {
  const [canvas, ctx] = baseCanvas(size);
  ctx.setTransform(size.widthPx / 648, 0, 0, size.heightPx / 1032, 0, 0);
  const W = 648;
  const H = 1032;

  ctx.fillStyle = "#23272e";
  ctx.fillRect(0, 36, W, 64);

  ctx.font = "700 28px Arial, Helvetica, sans-serif";
  ctx.fillStyle = INK;
  ctx.textAlign = "left";
  ctx.fillText(MOCKUP_SAMPLE_NAME, 48, 176);

  const x = 48;
  blankLine(ctx, "UNIVERSITY NAME", x, 232, 552);
  blankLine(ctx, "STUDENT NUMBER", x, 316, 552);
  blankLine(ctx, "ADDRESS", x, 400, 552);
  blankLine(ctx, "EMERGENCY CONTACT", x, 484, 552);
  blankLine(ctx, "CONTACT NUMBER", x, 568, 552);

  blankLine(ctx, "SIGNATURE", x, 668, 420);
  ctx.font = "italic 600 32px Arial, Helvetica, sans-serif";
  ctx.fillStyle = MUTED;
  ctx.textAlign = "left";
  ctx.fillText("Juan Dela Cruz", x + 24, 706);

  ctx.font = "400 17px Arial, Helvetica, sans-serif";
  ctx.fillStyle = MUTED;
  ctx.textAlign = "right";
  ctx.fillText("If found, please return to the Registrar's Office.", W - 48, H - 72);
  ctx.textAlign = "left";
  ctx.fillText("MOCKUP — NOT A VALID ID", 48, H - 24);

  return canvas;
}

export function renderMockupFront(size: MockupSize = DEFAULT_MOCKUP_SIZE): HTMLCanvasElement {
  return size.orientation === "portrait" ? renderPortraitFront(size) : renderLandscapeFront(size);
}

export function renderMockupBack(size: MockupSize = DEFAULT_MOCKUP_SIZE): HTMLCanvasElement {
  return size.orientation === "portrait" ? renderPortraitBack(size) : renderLandscapeBack(size);
}
