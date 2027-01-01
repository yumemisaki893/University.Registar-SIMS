"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { IdCard3D, type IdCard3DHandle } from "@/components/id/IdCard3D";
import { usePsdWorker } from "@/lib/psd/usePsdWorker";
import { getCachedMeta, putCachedMeta, hashPsdFile } from "@/lib/psd/cache";
import { compositeCardSide, geometryForMeta } from "@/lib/id/composite";
import { DEFAULT_MOCKUP_SIZE, MOCKUP_LABEL, MOCKUP_SIZES, MOCKUP_TEMPLATE_ID, detectStandardSize, getMockupSize, mockupGeometry, orientationOf, renderMockupBack, renderMockupFront, type MockupSizeId } from "@/lib/id/mockup";
import { generateStudentQr } from "@/lib/id/qr";
import { createIdUploadUrl, finalizeGeneratedId, attachSnapshot } from "@/lib/blob/uploads";
import { searchStudents } from "@/lib/sis/actions";
import type { CardGeometry, LayerMapping, ParsedPsdMeta } from "@/lib/id/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type TemplateOption = {
  id: string;
  name: string;
  layoutMode: "CARD_ONLY" | "MOCKUP";
  cardMaskLayerName: string | null;
  layerMappingJson: LayerMapping;
  frontLayerCount: number;
  backLayerCount: number;
  previewThumbUrl: string | null;
  psdBlobUrl: string;
  psdParsedCacheKey: string;
  isDefault: boolean;
};

export type StudentOption = {
  id: string;
  studentId: string;
  lrn: string;
  firstName: string;
  lastName: string;
  middleName?: string | null;
  suffix?: string | null;
  program: string;
  yearLevel: number;
  photoUrl?: string | null;
  publicVerifyToken?: string | null;
};

function fullName(s: StudentOption) {
  return [s.firstName, s.middleName, s.lastName, s.suffix].filter(Boolean).join(" ");
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Canvas export failed."))), "image/png"),
  );
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function GeneratorClient({
  templates,
  initialStudent,
  canPickStudent,
  canGenerate: canGenerateIssuance,
  isStudent,
}: {
  templates: TemplateOption[];
  initialStudent: StudentOption | null;
  canPickStudent: boolean;
  /** Students see their card as a prototype preview — no template picker. */
  isStudent: boolean;
  /** Official issuance is ICT-only; everyone else gets preview/export only. */
  canGenerate: boolean;
}) {
  const worker = usePsdWorker();
  const cardRef = useRef<IdCard3DHandle>(null);
  const [templateId, setTemplateId] = useState(() => templates.find((t) => t.isDefault)?.id ?? templates[0]?.id ?? MOCKUP_TEMPLATE_ID);
  const [mockupSizeId, setMockupSizeId] = useState<MockupSizeId>(DEFAULT_MOCKUP_SIZE.id);
  const [student, setStudent] = useState<StudentOption | null>(initialStudent);
  const [search, setSearch] = useState("");
  const [searchResults, setSearchResults] = useState<StudentOption[]>(initialStudent ? [initialStudent] : []);

  const [meta, setMeta] = useState<ParsedPsdMeta | null>(null);
  const [cacheHit, setCacheHit] = useState(false);
  const [frontCanvas, setFrontCanvas] = useState<HTMLCanvasElement | null>(null);
  const [backCanvas, setBackCanvas] = useState<HTMLCanvasElement | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [geometry, setGeometry] = useState<CardGeometry>({ widthPx: 1012, heightPx: 638, cornerRadiusPx: 28, thicknessUnits: 0.02 });
  const [flipped, setFlipped] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generatedId, setGeneratedId] = useState<string | null>(null);
  const [regenerate, setRegenerate] = useState(false);

  const template = useMemo(() => templates.find((t) => t.id === templateId) ?? null, [templates, templateId]);
  const isMockup = templateId === MOCKUP_TEMPLATE_ID;

  // Built-in mockup: no PSD parsing — compose the blank 86×54 mm card directly.
  useEffect(() => {
    if (!isMockup) return;
    const size = getMockupSize(mockupSizeId);
    const t = setTimeout(() => {
      setMeta(null);
      setCacheHit(false);
      setWarnings([]);
      setError(null);
      setBusy(null);
      setGeneratedId(null);
      setGeometry(mockupGeometry(size));
      setFrontCanvas(renderMockupFront(size));
      setBackCanvas(renderMockupBack(size));
    }, 0);
    return () => clearTimeout(t);
  }, [isMockup, mockupSizeId]);
  const mapping: LayerMapping = (template?.layerMappingJson ?? {}) as LayerMapping;
  const hasMapping = Object.values(mapping).some(Boolean);

  // Student search (staff only; students are locked to themselves by the server page).
  useEffect(() => {
    if (!canPickStudent) return;
    const t = setTimeout(async () => {
      const res = await searchStudents({ q: search, page: 1, pageSize: 10 });
      if (res.ok) setSearchResults(res.data.rows as unknown as StudentOption[]);
    }, 350);
    return () => clearTimeout(t);
  }, [search, canPickStudent]);

  const loadBitmapFromUrl = async (url: string): Promise<ImageBitmap | null> => {
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      return await createImageBitmap(blob);
    } catch {
      return null;
    }
  };

  const recomposite = useCallback(
    async (metaArg: ParsedPsdMeta, previewBitmap: ImageBitmap | null, studentArg: StudentOption, tpl: TemplateOption) => {
      const now = new Date();
      const values: Record<string, string> = {
        STUDENT_NAME: fullName(studentArg),
        STUDENT_ID: studentArg.studentId,
        LRN: studentArg.lrn,
        PROGRAM: studentArg.program,
        YEAR_LEVEL: `Year ${studentArg.yearLevel}`,
        ISSUE_DATE: now.toISOString().slice(0, 10),
        VALID_UNTIL: new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      };
      const geo = geometryForMeta(metaArg, tpl.layoutMode, tpl.cardMaskLayerName);
      setGeometry(geo);
      const photoBitmap = studentArg.photoUrl ? await loadBitmapFromUrl(studentArg.photoUrl) : null;
      const qrBitmap = (tpl.layerMappingJson as LayerMapping).QR_CODE
        ? await generateStudentQr(studentArg.id, studentArg.publicVerifyToken).catch(() => null)
        : null;
      const base = {
        meta: metaArg,
        getBitmap: worker.getBitmap,
        mapping: tpl.layerMappingJson as LayerMapping,
        values,
        photoBitmap: photoBitmap ?? undefined,
        qrBitmap: qrBitmap ?? undefined,
        cardGeometry: geo,
        layoutMode: tpl.layoutMode,
        cardMaskLayerName: tpl.cardMaskLayerName,
        previewBitmap: previewBitmap ?? undefined,
      };
      const front = await compositeCardSide({ ...base, side: "front" });
      setFrontCanvas(front.canvas);
      const allWarnings = [...front.warnings];
      const hasBack = tpl.backLayerCount > 0 || metaArg.layers.some((l) => l.name.startsWith("back/"));
      if (hasBack) {
        const back = await compositeCardSide({ ...base, side: "back" });
        setBackCanvas(back.canvas);
        allWarnings.push(...back.warnings);
      } else {
        setBackCanvas(null);
      }
      setWarnings([...new Set(allWarnings)]);
      return geo;
    },
    [worker.getBitmap],
  );

  // Parse/load PSD when template changes.
  useEffect(() => {
    if (!template) return;
    let cancelled = false;
    (async () => {
      setBusy("Parsing PSD…");
      setError(null);
      setMeta(null);
      setFrontCanvas(null);
      setBackCanvas(null);
      try {
        const res = await fetch(template.psdBlobUrl);
        if (!res.ok) throw new Error(`Template file fetch failed (${res.status}).`);
        const blob = await res.blob();
        const file = new File([blob], "template.psd", { type: "image/vnd.adobe.photoshop" });
        const hash = await hashPsdFile(file);
        const cached = hash === template.psdParsedCacheKey ? await getCachedMeta(hash) : null;
        let metaArg: ParsedPsdMeta;
        let previewBitmap: ImageBitmap | null = null;
        if (cached) {
          setCacheHit(true);
          metaArg = cached;
          // Preview bitmap lets us composite from cache without re-parsing.
          const pRes = await fetch(cached.previewDataUrl);
          previewBitmap = await createImageBitmap(await pRes.blob()).catch(() => null);
        } else {
          setCacheHit(false);
          metaArg = await worker.parse(file);
          await putCachedMeta(hash, metaArg);
        }
        if (cancelled) return;
        setMeta(metaArg);
        setWarnings(metaArg.warnings);
        if (student) await recomposite(metaArg, previewBitmap, student, template);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "PSD parse failed.");
      } finally {
        if (!cancelled) setBusy(null);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templateId]);

  // Re-composite when student changes (meta already loaded).
  useEffect(() => {
    if (!meta || !template || !student) return;
    let cancelled = false;
    (async () => {
      setBusy("Compositing…");
      try {
        const previewBitmap = cacheHit && meta.previewDataUrl ? await loadBitmapFromUrl(meta.previewDataUrl) : null;
        if (!cancelled) await recomposite(meta, previewBitmap, student, template);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Composite failed.");
      } finally {
        if (!cancelled) setBusy(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [student?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function uploadPng(blob: Blob, kind: "front" | "back" | "snapshot", genId?: string) {
    if (!template || !student) throw new Error("Select a template and student first.");
    const perm = await createIdUploadUrl({ kind, templateId: template.id, studentId: student.id, generatedId: genId });
    if (!perm.ok) throw new Error(perm.error.message);
    const pathname = `${perm.data.pathnamePrefix}${kind}-${Date.now()}.png`;
    const result = await upload(pathname, blob, {
      access: "public",
      contentType: "image/png",
      handleUploadUrl: perm.data.handleUploadUrl,
      clientPayload: perm.data.clientPayload,
    });
    return result.url;
  }

  async function onGenerate() {
    if (!template || !student || !frontCanvas) return;
    setBusy("Generating…");
    setError(null);
    try {
      const now = new Date();
      const frontUrl = await uploadPng(await canvasToBlob(frontCanvas), "front");
      const backUrl = backCanvas ? await uploadPng(await canvasToBlob(backCanvas), "back") : undefined;
      const res = await finalizeGeneratedId({
        templateId: template.id,
        studentId: student.id,
        frontPngBlobUrl: frontUrl,
        backPngBlobUrl: backUrl,
        mappingSnapshotJson: mapping,
        studentSnapshotJson: {
          STUDENT_NAME: fullName(student),
          STUDENT_ID: student.studentId,
          LRN: student.lrn,
          PROGRAM: student.program,
          YEAR_LEVEL: student.yearLevel,
          ISSUE_DATE: now.toISOString().slice(0, 10),
        },
        regenerate,
      });
      if (!res.ok) throw new Error(res.error.message);
      setGeneratedId(res.data.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generate failed (Blob token configured?).");
    } finally {
      setBusy(null);
    }
  }

  async function onDownloadSnapshot() {
    const blob = await cardRef.current?.snapshot();
    if (!blob) return;
    downloadBlob(blob, `id-3d-${student?.studentId ?? "card"}.png`);
    if (generatedId && template && student) {
      try {
        const url = await uploadPng(blob, "snapshot", generatedId);
        await attachSnapshot(generatedId, url);
      } catch {
        /* snapshot attached best-effort; download already delivered */
      }
    }
  }

  const canGenerate = canGenerateIssuance && !!template && !!student && !!frontCanvas && hasMapping && !busy;

  return (
    <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
      <div className="space-y-4">
        <section className="space-y-2 rounded-md border p-3">
          <h2 className="text-sm font-semibold">Student</h2>
          {canPickStudent ? (
            <>
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, LRN, ID…" aria-label="Search students" />
              <ul className="max-h-48 space-y-1 overflow-auto text-sm">
                {searchResults.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      className={`w-full rounded px-2 py-1 text-left hover:bg-accent ${student?.id === s.id ? "bg-accent font-medium" : ""}`}
                      onClick={() => setStudent(s)}
                    >
                      {fullName(s)} <span className="text-muted-foreground">({s.studentId})</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-sm">{student ? `${fullName(student)} (${student.studentId})` : "—"}</p>
          )}
        </section>

        {!isStudent && (
        <section className="space-y-2 rounded-md border p-3">
          <h2 className="text-sm font-semibold">Template</h2>
          <ul className="space-y-2">
            <li>
              <button
                type="button"
                className={`flex w-full items-center gap-2 rounded-md border p-2 text-left hover:bg-accent ${isMockup ? "border-primary" : ""}`}
                onClick={() => setTemplateId(MOCKUP_TEMPLATE_ID)}
                aria-pressed={isMockup}
              >
                <span aria-hidden className="flex h-10 w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-[4px] border bg-card px-1.5">
                  <span className="block h-[3px] w-10 bg-foreground/50" />
                  <span className="block h-[3px] w-7 bg-foreground/30" />
                  <span className="block h-[3px] w-10 bg-foreground/50" />
                </span>
                <span className="text-sm">
                  {MOCKUP_LABEL}
                  <span className="block text-xs text-muted-foreground">Credit-card size · sample: Juan Dela Cruz · blank university / student no.</span>
                </span>
              </button>
            </li>
            {isMockup && (
              <li>
                <div className="flex flex-wrap gap-1.5 pl-1" role="group" aria-label="Mockup ID size">
                  {MOCKUP_SIZES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={mockupSizeId === s.id}
                      onClick={() => setMockupSizeId(s.id)}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${mockupSizeId === s.id ? "border-primary bg-primary/10" : "hover:bg-accent"}`}
                    >
                      <span aria-hidden className={`block border-[1.5px] border-current ${s.orientation === "portrait" ? "h-4 w-3" : "h-3 w-4"}`} />
                      {s.label}
                    </button>
                  ))}
                </div>
                <p className="pl-1 pt-1 text-[11px] text-muted-foreground">
                  {getMockupSize(mockupSizeId).widthMm} × {getMockupSize(mockupSizeId).heightMm} mm ({getMockupSize(mockupSizeId).widthPx} × {getMockupSize(mockupSizeId).heightPx} px). PSD templates keep their own size.
                </p>
              </li>
            )}
            {templates.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  className={`flex w-full items-center gap-2 rounded-md border p-2 text-left hover:bg-accent ${t.id === templateId ? "border-primary" : ""}`}
                  onClick={() => setTemplateId(t.id)}
                >
                  {t.previewThumbUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={t.previewThumbUrl} alt="" className="h-10 w-16 rounded object-cover" />
                  ) : (
                    <span className="flex h-10 w-16 items-center justify-center rounded bg-muted text-[10px]">no preview</span>
                  )}
                  <span className="text-sm">
                    {t.name}
                    {t.isDefault && <Badge className="ml-1">default</Badge>}
                    <span className="block text-xs text-muted-foreground">{t.layoutMode}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {templates.length === 0 && <p className="text-sm text-muted-foreground">No active templates. An admin must upload one.</p>}
          {template && meta && (
            <p className="text-xs text-muted-foreground" aria-live="polite">
              Detected PSD size: <span className="font-medium text-foreground">{geometry.widthPx} × {geometry.heightPx} px ({orientationOf(geometry.widthPx, geometry.heightPx)})</span>
              {detectStandardSize(geometry.widthPx, geometry.heightPx)
                ? ` — matches ${detectStandardSize(geometry.widthPx, geometry.heightPx)!.label}`
                : " — custom size, used as-is in 3D"}
              . The 3D card adopts this size automatically.
            </p>
          )}
        </section>
        )}

        <section className="space-y-2 rounded-md border p-3">
          <h2 className="text-sm font-semibold">{canGenerateIssuance ? "Generate" : "Preview & export"}</h2>
          {isMockup && !isStudent && (
            <p className="text-xs text-muted-foreground">
              Mockup preview only ({getMockupSize(mockupSizeId).widthMm} × {getMockupSize(mockupSizeId).heightMm} mm) — university and student number are blank lines; Juan Dela Cruz is a sample holder for layout purposes. Select a real PSD template and student to generate an official ID.
            </p>
          )}
          {canGenerateIssuance && !hasMapping && template && <p className="text-xs text-destructive">This template has no layer mapping yet (Admin: map layers first).</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {generatedId && <p className="text-sm text-green-700 dark:text-green-400">Generated ID recorded ({generatedId.slice(0, 8)}…).</p>}
          {canGenerateIssuance ? (
            <div className="flex flex-wrap gap-2">
              <Button disabled={!canGenerate} onClick={onGenerate}>{busy === "Generating…" ? "Generating…" : "Generate"}</Button>
              <label className="inline-flex items-center gap-1 text-sm">
                <input type="checkbox" checked={regenerate} onChange={(e) => setRegenerate(e.target.checked)} /> Regenerate (&lt;24h)
              </label>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Official ID generation is restricted to ICT accounts. You can preview and download your card.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={!frontCanvas} onClick={async () => downloadBlob(await canvasToBlob(frontCanvas!), `id-front-${student?.studentId ?? "card"}.png`)}>
              Download flat PNG
            </Button>
            {backCanvas && (
              <Button variant="outline" size="sm" onClick={async () => downloadBlob(await canvasToBlob(backCanvas), `id-back-${student?.studentId ?? "card"}.png`)}>
                Download back PNG
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={onDownloadSnapshot}>Download 3D snapshot</Button>
            <Button variant="outline" size="sm" onClick={() => setFlipped((v) => !v)}>Flip card</Button>
            <label className="inline-flex items-center gap-1 text-sm">
              <input type="checkbox" checked={autoRotate} onChange={(e) => setAutoRotate(e.target.checked)} /> Auto-rotate
            </label>
          </div>
          {warnings.length > 0 && (
            <details className="text-xs">
              <summary className="cursor-pointer font-medium">Warnings ({warnings.length})</summary>
              <ul className="mt-1 list-disc pl-4 text-muted-foreground">
                {warnings.map((w, i) => <li key={i}>{w}</li>)}
              </ul>
            </details>
          )}
          <p className="text-xs text-muted-foreground">
            {busy ??
              (isStudent
                ? "Drag to rotate, click card to flip."
                : isMockup
                  ? `Mockup: ${getMockupSize(mockupSizeId).widthMm} × ${getMockupSize(mockupSizeId).heightMm} mm, ${getMockupSize(mockupSizeId).widthPx} × ${getMockupSize(mockupSizeId).heightPx} px. Drag to rotate, click card to flip.`
                  : meta
                    ? `PSD parsed: ${meta.width}×${meta.height}, ${meta.layerCount} layers${cacheHit ? " (IndexedDB cache hit)" : ""}. Drag to rotate, click card to flip.`
                    : "Select a template to parse.")}
          </p>
        </section>
      </div>

      <section className="rounded-md border p-3">
        <IdCard3D
          ref={cardRef}
          frontCanvas={frontCanvas}
          backCanvas={backCanvas}
          geometry={geometry}
          autoRotate={autoRotate}
          flipped={flipped}
          onFlipRequest={() => setFlipped((v) => !v)}
        />
      </section>
    </div>
  );
}
