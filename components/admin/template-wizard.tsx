"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { usePsdWorker } from "@/lib/psd/usePsdWorker";
import { getCachedMeta, putCachedMeta, hashPsdFile } from "@/lib/psd/cache";
import { uploadPsdTemplate, updateTemplateMapping, saveTemplateThumbnail } from "@/lib/id/actions";
import { compositeCardSide } from "@/lib/id/composite";
import { FALLBACK_FONT_FAMILIES } from "@/lib/id/fontLoader";
import type { LayerMapping, ParsedPsdMeta } from "@/lib/id/types";
import { TEXT_FIELDS, IMAGE_FIELDS } from "@/lib/id/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const ALL_FIELDS = [
  ...TEXT_FIELDS.map((f) => ({ field: f, kind: "text" as const })),
  ...IMAGE_FIELDS.map((f) => ({ field: f, kind: "image" as const })),
];

const SAMPLE_VALUES: Record<string, string> = {
  STUDENT_NAME: "Dela Cruz, Juan",
  STUDENT_ID: "2026-0001",
  LRN: "123456789012",
  PROGRAM: "BS Computer Science",
  YEAR_LEVEL: "Year 1",
  ISSUE_DATE: "2026-12-22",
  VALID_UNTIL: "2027-12-22",
};

export function TemplateWizard() {
  const router = useRouter();
  const worker = usePsdWorker();
  const [step, setStep] = useState(1);
  const [file, setFile] = useState<File | null>(null);
  const [meta, setMeta] = useState<ParsedPsdMeta | null>(null);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [layoutMode, setLayoutMode] = useState<"CARD_ONLY" | "MOCKUP">("CARD_ONLY");
  const [maskLayer, setMaskLayer] = useState("");
  const [mapping, setMapping] = useState<LayerMapping>({});
  const [previewValues, setPreviewValues] = useState<Record<string, string>>({ ...SAMPLE_VALUES });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cacheHit, setCacheHit] = useState(false);

  const textLayers = useMemo(() => meta?.layers.filter((l) => l.kind === "text") ?? [], [meta]);
  const imageLayers = useMemo(() => meta?.layers.filter((l) => l.kind === "image") ?? [], [meta]);

  async function onFileChosen(f: File | undefined) {
    setError(null);
    if (!f) return;
    if (!/\.psd$/i.test(f.name)) return setError("Please choose a .psd file.");
    if (f.size > 50 * 1024 * 1024) return setError("PSD exceeds 50 MB.");
    setFile(f);
    setBusy(true);
    try {
      const hash = await hashPsdFile(f);
      const cached = await getCachedMeta(hash);
      if (cached) {
        setCacheHit(true);
        setMeta(cached);
        setPreviewUrl(cached.previewDataUrl);
      } else {
        const parsed = await worker.parse(f);
        await putCachedMeta(hash, parsed);
        setCacheHit(false);
        setMeta(parsed);
        setPreviewUrl(parsed.previewDataUrl);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "PSD parse failed.");
    } finally {
      setBusy(false);
    }
  }

  async function onUpload() {
    if (!file || !meta) return;
    setBusy(true);
    setError(null);
    const res = await uploadPsdTemplate(file, {
      name: name || file.name.replace(/\.psd$/i, ""),
      description: description || undefined,
      layoutMode,
      cardMaskLayerName: layoutMode === "MOCKUP" ? maskLayer || undefined : undefined,
      frontLayerCount: meta.layerCount,
      backLayerCount: 0,
    });
    setBusy(false);
    if (!res.ok) return setError(res.error.message);
    setTemplateId(res.data.templateId);
    if (meta.previewDataUrl) {
      // Thumbnail is best-effort (real Blob token required server-side).
      await saveTemplateThumbnail(res.data.templateId, meta.previewDataUrl).catch(() => null);
    }
    setStep(2);
  }

  async function renderLivePreview(next: LayerMapping, values: Record<string, string>) {
    if (!meta) return;
    try {
      const geo = { widthPx: meta.width, heightPx: meta.height, cornerRadiusPx: 28, thicknessUnits: 0.02 };
      const out = await compositeCardSide({
        meta,
        getBitmap: worker.getBitmap,
        mapping: next,
        values,
        side: "front",
        cardGeometry: geo,
        layoutMode,
        cardMaskLayerName: layoutMode === "MOCKUP" ? maskLayer : null,
      });
      setPreviewUrl(out.canvas.toDataURL("image/png"));
    } catch {
      /* composite errors surface on save/generate */
    }
  }

  function setField(field: string, layerName: string, fontOverride?: string) {
    const next = { ...mapping };
    if (!layerName) delete (next as Record<string, unknown>)[field];
    else if (TEXT_FIELDS.includes(field as (typeof TEXT_FIELDS)[number])) {
      (next as Record<string, unknown>)[field] = { layerName, ...(fontOverride ? { fontOverride } : {}) };
    } else {
      (next as Record<string, unknown>)[field] = { layerName };
    }
    setMapping(next);
    void renderLivePreview(next, previewValues);
  }

  async function onSaveMapping() {
    if (!templateId || !meta) return;
    setBusy(true);
    setError(null);
    const res = await updateTemplateMapping(
      templateId,
      mapping,
      layoutMode,
      layoutMode === "MOCKUP" ? maskLayer : undefined,
      meta.layers.map((l) => l.name),
    );
    setBusy(false);
    if (!res.ok) return setError(res.error.message);
    router.push(`/admin/templates/${templateId}`);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <ol className="flex gap-2 text-sm">
        {["1 Upload PSD", "2 Layout & mask", "3 Layer mapping", "4 Save"].map((label, i) => (
          <li key={label} className={step === i + 1 ? "font-semibold underline" : "text-muted-foreground"}>{label}</li>
        ))}
      </ol>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {step === 1 && (
        <div className="space-y-3 rounded-md border p-4">
          <label className="block space-y-1 text-sm">Template name<Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Default ID Card 2026" /></label>
          <label className="block space-y-1 text-sm">Description<Input value={description} onChange={(e) => setDescription(e.target.value)} /></label>
          <label className="block space-y-1 text-sm">
            PSD file (≤50 MB)
            <input type="file" accept=".psd" onChange={(e) => void onFileChosen(e.target.files?.[0])} className="block text-sm" />
          </label>
          {busy && <p className="text-sm text-muted-foreground">Parsing in worker…</p>}
          {cacheHit && <p className="text-sm">IndexedDB cache hit — no re-parse needed.</p>}
          {meta && (
            <p className="text-sm text-muted-foreground">
              Parsed: {meta.width}×{meta.height}, {meta.layerCount} layers. {meta.warnings.length} warning(s).
            </p>
          )}
          {previewUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewUrl} alt="PSD composite preview" className="max-h-64 rounded border object-contain" />
          )}
          <Button disabled={!file || !meta || busy} onClick={onUpload}>Upload to Blob</Button>
          {file && !meta && !busy && <span className="text-xs text-muted-foreground">File selected — parsing…</span>}
        </div>
      )}

      {step === 2 && templateId && (
        <div className="space-y-3 rounded-md border p-4">
          <p className="text-sm font-semibold">Layout mode</p>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="layout" checked={layoutMode === "CARD_ONLY"} onChange={() => setLayoutMode("CARD_ONLY")} /> CARD_ONLY — the PSD canvas is the card face
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="layout" checked={layoutMode === "MOCKUP"} onChange={() => setLayoutMode("MOCKUP")} /> MOCKUP — crop to a mask layer inside a scene
          </label>
          {layoutMode === "MOCKUP" && (
            <label className="block space-y-1 text-sm">
              CARD_MASK layer
              <select value={maskLayer} onChange={(e) => setMaskLayer(e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm">
                <option value="">Select a layer…</option>
                {meta?.layers.map((l) => (
                  <option key={l.id} value={l.name}>{l.name} ({l.kind}, {l.width}×{l.height})</option>
                ))}
              </select>
            </label>
          )}
          <Button onClick={() => setStep(3)}>Continue to mapping</Button>
        </div>
      )}

      {step === 3 && templateId && meta && (
        <div className="grid gap-4 lg:grid-cols-[1fr_420px]">
          <div className="space-y-2">
            {ALL_FIELDS.map(({ field, kind }) => {
              const entry = (mapping as Record<string, { layerName: string; fontOverride?: string } | undefined>)[field];
              const options = kind === "text" ? textLayers : imageLayers;
              return (
                <div key={field} className="grid items-end gap-2 rounded-md border p-3 sm:grid-cols-3">
                  <label className="block space-y-1 text-sm">
                    {field}
                    <select
                      className="flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm"
                      value={entry?.layerName ?? ""}
                      onChange={(e) => setField(field, e.target.value, entry?.fontOverride)}
                    >
                      <option value="">— unmapped —</option>
                      {options.map((l) => (
                        <option key={l.id} value={l.name}>{l.name}</option>
                      ))}
                    </select>
                  </label>
                  {kind === "text" && (
                    <label className="block space-y-1 text-sm">
                      Font override
                      <select
                        className="flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm"
                        value={entry?.fontOverride ?? ""}
                        onChange={(e) => setField(field, entry?.layerName ?? "", e.target.value || undefined)}
                      >
                        <option value="">(PSD font)</option>
                        {FALLBACK_FONT_FAMILIES.map((f) => (
                          <option key={f} value={f}>{f}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className="block space-y-1 text-sm">
                    Preview value
                    <Input
                      value={previewValues[field] ?? ""}
                      onChange={(e) => {
                        const next = { ...previewValues, [field]: e.target.value };
                        setPreviewValues(next);
                        void renderLivePreview(mapping, next);
                      }}
                    />
                  </label>
                </div>
              );
            })}
            <div className="flex gap-2">
              <Button disabled={busy} onClick={onSaveMapping}>Save mapping</Button>
              <Button variant="outline" asChild><Link href="/admin/templates">Cancel</Link></Button>
            </div>
          </div>
          <div className="self-start rounded-md border p-3 lg:sticky lg:top-4">
            <p className="mb-2 text-sm font-semibold">Live composite preview</p>
            {previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="Mapped composite preview" className="w-full rounded object-contain" />
            ) : (
              <p className="text-sm text-muted-foreground">Map a layer to see it here.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
