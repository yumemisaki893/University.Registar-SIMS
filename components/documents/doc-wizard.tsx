"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { usePsdWorker } from "@/lib/psd/usePsdWorker";
import { getCachedMeta, putCachedMeta, hashPsdFile } from "@/lib/psd/cache";
import { compositeDocumentPage } from "@/lib/id/compositeDocument";
import { updateDocumentMapping, uploadDocumentTemplate } from "@/lib/documents/actions";
import type { DocumentLayerMapping, ParsedPsdMeta } from "@/lib/id/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const TEXT_FIELDS = [
  "STUDENT_NAME", "STUDENT_ID", "LRN", "PROGRAM", "YEAR_LEVEL", "CURRICULUM",
  "ISSUE_DATE", "VERIFICATION_CODE", "ACADEMIC_YEAR", "TERM_LABEL", "GWA", "UNITS_EARNED",
];
const IMAGE_FIELDS = ["STUDENT_PHOTO", "REGISTRAR_SIGNATURE", "DEAN_SIGNATURE", "UNIVERSITY_SEAL", "QR_CODE"];
const SAMPLE: Record<string, string> = {
  STUDENT_NAME: "Dela Cruz, Juan", STUDENT_ID: "2026-0001", LRN: "123456789012",
  PROGRAM: "BS Computer Science", YEAR_LEVEL: "Year 1", CURRICULUM: "2024",
  ISSUE_DATE: "2026-12-22", VERIFICATION_CODE: "ABC123XYZ9", ACADEMIC_YEAR: "2026-2027",
  TERM_LABEL: "First Semester AY 2026-2027", GWA: "1.85", UNITS_EARNED: "42",
};
const SAMPLE_ROWS = Array.from({ length: 6 }, (_, i) => ({
  term: "2026-1", code: `CS10${i + 1}`, title: "Sample Course", units: "3", grade: "1.50", remarks: "",
}));

export function DocumentWizard() {
  const router = useRouter();
  const worker = usePsdWorker();
  const [step, setStep] = useState(1);
  const [file, setFile] = useState<File | null>(null);
  const [meta, setMeta] = useState<ParsedPsdMeta | null>(null);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [kind, setKind] = useState("TRANSCRIPT_OF_RECORDS");
  const [name, setName] = useState("");
  const [mapping, setMapping] = useState<DocumentLayerMapping>({});
  const [slotName, setSlotName] = useState("");
  const [tableFields, setTableFields] = useState<Record<string, string>>({ term: "", code: "", title: "", units: "", grade: "", remarks: "" });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const textLayers = useMemo(() => meta?.layers.filter((l) => l.kind === "text") ?? [], [meta]);
  const imageLayers = useMemo(() => meta?.layers.filter((l) => l.kind === "image") ?? [], [meta]);
  const pages = meta?.pages ?? [];

  async function onFileChosen(f: File | undefined) {
    setError(null);
    if (!f) return;
    if (!/\.psd$/i.test(f.name)) return setError("Please choose a .psd file.");
    if (f.size > 100 * 1024 * 1024) return setError("PSD exceeds 100 MB.");
    setFile(f);
    setBusy(true);
    try {
      const hash = await hashPsdFile(f);
      const cached = await getCachedMeta(hash);
      if (cached) {
        setMeta(cached);
        setPreviewUrl(cached.previewDataUrl);
      } else {
        const parsed = await worker.parse(f);
        await putCachedMeta(hash, parsed);
        setMeta(parsed);
        setPreviewUrl(parsed.previewDataUrl);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Parse failed.");
    } finally {
      setBusy(false);
    }
  }

  async function onUpload() {
    if (!file || !meta) return;
    setBusy(true);
    setError(null);
    const res = await uploadDocumentTemplate(file, {
      kind,
      name: name || file.name.replace(/\.psd$/i, ""),
      pageWidthPx: meta.pages?.[0]?.width ?? meta.width,
      pageHeightPx: meta.pages?.[0]?.height ?? meta.height,
      pageCount: meta.pages?.length ?? 1,
    });
    setBusy(false);
    if (!res.ok) return setError(res.error.message);
    setTemplateId(res.data.templateId);
    setStep(2);
  }

  async function renderPreview(next: DocumentLayerMapping, slot: string, fields: Record<string, string>) {
    if (!meta) return;
    try {
      const fieldsPerRow = Object.entries(fields).filter(([, v]) => v).map(([field, layerName]) => ({ field, layerName }));
      const out = await compositeDocumentPage({
        meta,
        getBitmap: worker.getBitmap,
        mapping: next,
        values: SAMPLE,
        tableData: slot && fieldsPerRow.length ? { rows: SAMPLE_ROWS, slotLayerName: slot, fieldsPerRow } : undefined,
        pageIndex: 0,
      });
      setPreviewUrl(out.canvas.toDataURL("image/png"));
    } catch {
      /* preview is best-effort */
    }
  }

  function setField(field: string, layerName: string) {
    const next = { ...mapping };
    if (!layerName) delete next[field];
    else next[field] = { layerName };
    setMapping(next);
    void renderPreview(next, slotName, tableFields);
  }

  async function onSave() {
    if (!templateId) return;
    setBusy(true);
    setError(null);
    const full: DocumentLayerMapping = { ...mapping };
    if (slotName) full["TABLE_SLOT"] = { layerName: slotName };
    for (const [field, layerName] of Object.entries(tableFields)) {
      if (layerName) full[`TABLE_${field.toUpperCase()}`] = { layerName };
    }
    const res = await updateDocumentMapping(templateId, full);
    setBusy(false);
    if (!res.ok) return setError(res.error.message);
    router.push("/admin/documents");
    router.refresh();
  }

  const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";

  return (
    <div className="space-y-4">
      <ol className="flex gap-2 text-sm">
        {["1 Upload PSD", "2 Layout & pages", "3 Mapping + table", "4 Preview & save"].map((label, i) => (
          <li key={label} className={step === i + 1 ? "font-semibold underline" : "text-muted-foreground"}>{label}</li>
        ))}
      </ol>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {step === 1 && (
        <div className="space-y-3 rounded-md border p-4">
          <label className="block space-y-1 text-sm">Kind
            <select className={selectCls} value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="TRANSCRIPT_OF_RECORDS">Transcript of Records</option>
              <option value="DIPLOMA">Diploma</option>
              <option value="CERTIFICATE_OF_ENROLLMENT">Certificate of Enrollment</option>
              <option value="CERTIFICATE_OF_GRADES">Certificate of Grades</option>
              <option value="CERTIFICATE_OF_COMPLETION">Certificate of Completion</option>
            </select>
          </label>
          <label className="block space-y-1 text-sm">Template name<Input value={name} onChange={(e) => setName(e.target.value)} placeholder="TOR 2026" /></label>
          <label className="block space-y-1 text-sm">PSD file (≤100 MB)
            <input type="file" accept=".psd" onChange={(e) => void onFileChosen(e.target.files?.[0])} className="block text-sm" />
          </label>
          {busy && <p className="text-sm text-muted-foreground">Parsing in worker…</p>}
          {meta && (
            <p className="text-sm text-muted-foreground">
              Parsed as {meta.mode} mode: {meta.width}×{meta.height}, {meta.layerCount} layers
              {meta.pages ? `, ${meta.pages.length} PAGE_n group(s)` : ""}. {meta.warnings.length} warning(s).
            </p>
          )}
          {previewUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewUrl} alt="PSD preview" className="max-h-64 rounded border object-contain" />
          )}
          <Button disabled={!file || !meta || busy} onClick={onUpload}>Upload to Blob</Button>
        </div>
      )}

      {step === 2 && templateId && (
        <div className="space-y-3 rounded-md border p-4">
          <p className="text-sm font-semibold">Layout mode: PAGE (auto-detected)</p>
          {pages.length > 0 ? (
            <p className="text-sm text-muted-foreground">
              Detected {pages.length} page group(s): {pages.map((p) => `PAGE_${p.pageNumber} (${p.width}×${p.height})`).join(", ")}.
              Groups named other than PAGE_n are treated as flat page-1 layers.
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">No PAGE_n groups found — the whole canvas is page 1.</p>
          )}
          <Button onClick={() => setStep(3)}>Continue to mapping</Button>
        </div>
      )}

      {step === 3 && templateId && meta && (
        <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
          <div className="space-y-2">
            {TEXT_FIELDS.map((field) => (
              <label key={field} className="grid items-center gap-2 text-sm sm:grid-cols-[160px_1fr]">
                <span className="font-medium">{field}</span>
                <select className={selectCls} value={mapping[field]?.layerName ?? ""} onChange={(e) => setField(field, e.target.value)}>
                  <option value="">— unmapped —</option>
                  {textLayers.map((l) => <option key={l.id} value={l.name}>{l.name}</option>)}
                </select>
              </label>
            ))}
            {IMAGE_FIELDS.map((field) => (
              <label key={field} className="grid items-center gap-2 text-sm sm:grid-cols-[160px_1fr]">
                <span className="font-medium">{field}</span>
                <select className={selectCls} value={mapping[field]?.layerName ?? ""} onChange={(e) => setField(field, e.target.value)}>
                  <option value="">— unmapped —</option>
                  {imageLayers.map((l) => <option key={l.id} value={l.name}>{l.name}</option>)}
                </select>
              </label>
            ))}
            <div className="rounded-md border p-3">
              <p className="mb-2 text-sm font-semibold">Table slot (transcript rows)</p>
              <label className="block space-y-1 text-sm">Slot group layer
                <select className={selectCls} value={slotName} onChange={(e) => { setSlotName(e.target.value); void renderPreview(mapping, e.target.value, tableFields); }}>
                  <option value="">— none —</option>
                  {meta.layers.filter((l) => l.kind === "group").map((l) => <option key={l.id} value={l.name}>{l.name}</option>)}
                  {meta.layers.filter((l) => l.name.toUpperCase().includes("ROW")).map((l) => <option key={l.id} value={l.name}>{l.name}</option>)}
                </select>
              </label>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {["term", "code", "title", "units", "grade", "remarks"].map((f) => (
                  <label key={f} className="block space-y-1 text-sm">Column {f}
                    <select
                      className={selectCls}
                      value={tableFields[f] ?? ""}
                      onChange={(e) => {
                        const next = { ...tableFields, [f]: e.target.value };
                        setTableFields(next);
                        void renderPreview(mapping, slotName, next);
                      }}
                    >
                      <option value="">—</option>
                      {textLayers.map((l) => <option key={l.id} value={l.name}>{l.name}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            </div>
            <div className="flex gap-2">
              <Button onClick={() => setStep(4)}>Preview & save</Button>
              <Button variant="outline" asChild><Link href="/admin/documents">Cancel</Link></Button>
            </div>
          </div>
          <div className="self-start rounded-md border p-3 lg:sticky lg:top-4">
            <p className="mb-2 text-sm font-semibold">Live preview (sample student)</p>
            {previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="Mapped document preview" className="w-full rounded object-contain" />
            ) : (
              <p className="text-sm text-muted-foreground">Map a layer to see it here.</p>
            )}
          </div>
        </div>
      )}

      {step === 4 && templateId && (
        <div className="space-y-3 rounded-md border p-4">
          <p className="text-sm">Review the live preview, then save. Mappings are stored with the template; documents composite per-student at issue time.</p>
          {previewUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewUrl} alt="Final preview" className="max-h-96 rounded border object-contain" />
          )}
          <div className="flex gap-2">
            <Button disabled={busy} onClick={onSave}>{busy ? "Saving…" : "Save template"}</Button>
            <Button variant="outline" onClick={() => setStep(3)}>Back to mapping</Button>
          </div>
        </div>
      )}
    </div>
  );
}
