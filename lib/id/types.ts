/**
 * PSD pipeline types.
 *
 * STABILITY CONTRACT: `ParsedLayer.id` must be stable across re-parses of the same
 * PSD file so cached layer mappings remain valid. The worker derives ids as:
 *   1. layer name, when unique within the PSD (primary key — survives layer
 *      reordering and ag-psd internal id changes), else
 *   2. the ag-psd `id` field, else
 *   3. the tree path (e.g. "Group/TextLayer") as a last resort.
 * `LayerMapping` is keyed by layer *name* (see below), so names are the effective
 * primary key; keep template layer names unique in the source PSD.
 */

export type PsdLayerKind = "text" | "image" | "shape" | "group" | "smartobject";

export interface ParsedLayerText {
  content: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: string;
  color: string; // hex, e.g. "#1a1a1a"
  align: "left" | "center" | "right";
  lineHeight?: number;
  letterSpacing?: number;
}

export interface ParsedLayer {
  id: string; // stable id (see contract above)
  parentId?: string; // Phase 6: immediate group layer id (for document table slots)
  name: string;
  kind: PsdLayerKind;
  visible: boolean;
  x: number; // absolute coordinates in PSD canvas
  y: number;
  width: number;
  height: number;
  opacity: number; // 0..1
  blendMode: string;
  text?: ParsedLayerText;
  imageBitmapId?: string; // worker-side bitmap cache key (= id)
}

export interface ParsedPage {
  pageNumber: number;
  width: number;
  height: number;
  layers: ParsedLayer[]; // bottom → top within the page group
}

export interface ParsedPsdMeta {
  width: number;
  height: number;
  layerCount: number;
  layers: ParsedLayer[]; // flattened, z-order bottom → top
  previewDataUrl: string; // flattened composite PNG (base64 data URL)
  warnings: string[];
  /** Phase 6: 'page' when top-level PAGE_n groups exist, else 'card'. */
  mode: "card" | "page";
  pages?: ParsedPage[];
}

export type DocumentLayerMapping = Record<string, { layerName: string; fontOverride?: string }>;

export interface LayerMappingEntry {
  layerName: string;
  fontOverride?: string;
}

export interface LayerMapping {
  STUDENT_NAME?: LayerMappingEntry;
  STUDENT_ID?: LayerMappingEntry;
  LRN?: LayerMappingEntry;
  PROGRAM?: LayerMappingEntry;
  YEAR_LEVEL?: LayerMappingEntry;
  PHOTO?: { layerName: string };
  QR_CODE?: { layerName: string };
  SIGNATURE?: { layerName: string };
  ISSUE_DATE?: LayerMappingEntry;
  VALID_UNTIL?: LayerMappingEntry;
}

export type LayerMappingField = keyof LayerMapping;

export const TEXT_FIELDS: LayerMappingField[] = [
  "STUDENT_NAME", "STUDENT_ID", "LRN", "PROGRAM", "YEAR_LEVEL", "ISSUE_DATE", "VALID_UNTIL",
];
export const IMAGE_FIELDS: LayerMappingField[] = ["PHOTO", "QR_CODE", "SIGNATURE"];

export interface CardGeometry {
  widthPx: number;
  heightPx: number;
  cornerRadiusPx: number;
  thicknessUnits: number; // Three.js world units, default 0.02
}

export const DEFAULT_CARD_GEOMETRY: Omit<CardGeometry, "widthPx" | "heightPx"> = {
  cornerRadiusPx: 28,
  thicknessUnits: 0.02,
};

/** Worker message protocol. */
export type PsdWorkerRequest =
  | { type: "parse"; id: string; file: File }
  | { type: "getBitmap"; id: string; layerId: string }
  | { type: "ping"; id: string }
  | { type: "dispose"; id: string };

export type PsdWorkerResponse =
  | { type: "parsed"; id: string; meta: ParsedPsdMeta }
  | { type: "bitmap"; id: string; layerId: string; bitmap: ImageBitmap }
  | { type: "pong"; id: string }
  | { type: "disposed"; id: string }
  | { type: "error"; id?: string; message: string; stack?: string };
