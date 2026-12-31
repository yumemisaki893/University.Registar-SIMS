import type { CardGeometry } from "./types";

/**
 * Built-in mockup ID template (no PSD required).
 * Physical size: 86 mm × 54 mm (3.375 × 2.125 in) — standard credit-card size.
 * Rendered at 12 px/mm → 1032 × 648 px, matching the physical aspect exactly.
 * Sample holder: Juan Dela Cruz. University name and student number are
 * intentionally blank lines — this is a layout mockup, not a filled record.
 */
export const MOCKUP_TEMPLATE_ID = "__mockup_86x54__";
export const MOCKUP_WIDTH_PX = 1032; // 86 mm × 12
export const MOCKUP_HEIGHT_PX = 648; // 54 mm × 12
export const MOCKUP_LABEL = "Mockup — blank 86 × 54 mm";
export const MOCKUP_SAMPLE_NAME = "JUAN DELA CRUZ";

export function mockupGeometry(): CardGeometry {
  return {
    widthPx: MOCKUP_WIDTH_PX,
    heightPx: MOCKUP_HEIGHT_PX,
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
  // Head + shoulders silhouette.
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

function baseCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = MOCKUP_WIDTH_PX;
  canvas.height = MOCKUP_HEIGHT_PX;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D unavailable.");
  const grad = ctx.createLinearGradient(0, 0, MOCKUP_WIDTH_PX, MOCKUP_HEIGHT_PX);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(1, "#e8edf3");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, MOCKUP_WIDTH_PX, MOCKUP_HEIGHT_PX);
  return [canvas, ctx];
}

export function renderMockupFront(): HTMLCanvasElement {
  const [canvas, ctx] = baseCanvas();

  // Header band — university name is a blank line.
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, 0, MOCKUP_WIDTH_PX, 118);
  ctx.fillStyle = "#9db8d8";
  ctx.font = "600 20px Arial, Helvetica, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("U N I V E R S I T Y   N A M E", MOCKUP_WIDTH_PX / 2, 44);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(MOCKUP_WIDTH_PX / 2 - 270, 84);
  ctx.lineTo(MOCKUP_WIDTH_PX / 2 + 270, 84);
  ctx.stroke();

  // Photo placeholder (left).
  photoPlaceholder(ctx, 56, 158, 230, 300);

  // Holder details (right) — only the sample name is filled in.
  const x = 330;
  caption(ctx, "NAME", x, 196);
  ctx.font = "700 46px Arial, Helvetica, sans-serif";
  ctx.fillStyle = INK;
  ctx.textAlign = "left";
  ctx.fillText(MOCKUP_SAMPLE_NAME, x, 248);

  blankLine(ctx, "COURSE / PROGRAM", x, 312, 600);
  blankLine(ctx, "STUDENT NUMBER", x, 398, 600);
  blankLine(ctx, "YEAR LEVEL", x + 330, 398, 270);

  // Footer strip.
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, MOCKUP_HEIGHT_PX - 54, MOCKUP_WIDTH_PX, 54);
  ctx.font = "600 19px Arial, Helvetica, sans-serif";
  ctx.fillStyle = "#cfe0f2";
  ctx.textAlign = "left";
  ctx.fillText("STUDENT IDENTIFICATION CARD", 56, MOCKUP_HEIGHT_PX - 20);
  ctx.textAlign = "right";
  ctx.fillStyle = "#8fa9c9";
  ctx.fillText("MOCKUP — NOT A VALID ID", MOCKUP_WIDTH_PX - 56, MOCKUP_HEIGHT_PX - 20);

  return canvas;
}

export function renderMockupBack(): HTMLCanvasElement {
  const [canvas, ctx] = baseCanvas();

  // Magnetic stripe.
  ctx.fillStyle = "#23272e";
  ctx.fillRect(0, 36, MOCKUP_WIDTH_PX, 64);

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

  // Signature line.
  blankLine(ctx, "SIGNATURE", x, 512, 430);
  ctx.font = "italic 600 30px Arial, Helvetica, sans-serif";
  ctx.fillStyle = MUTED;
  ctx.textAlign = "left";
  ctx.fillText("Juan Dela Cruz", x + 24, 548);

  ctx.font = "400 17px Arial, Helvetica, sans-serif";
  ctx.fillStyle = MUTED;
  ctx.textAlign = "right";
  ctx.fillText("If found, please return to the Registrar's Office.", MOCKUP_WIDTH_PX - 56, MOCKUP_HEIGHT_PX - 24);
  ctx.textAlign = "left";
  ctx.fillText("MOCKUP — NOT A VALID ID", 56, MOCKUP_HEIGHT_PX - 24);

  return canvas;
}
