"use client";

import { useMemo, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { IdCard3D, type IdCard3DHandle } from "@/components/id/IdCard3D";
import { usePsdWorker } from "@/lib/psd/usePsdWorker";
import { compositeDocumentPage } from "@/lib/id/compositeDocument";
import { generateDocumentQr } from "@/lib/id/qr";
import { getDocumentData, getDocumentUploadInfo, issueDocument } from "@/lib/documents/actions";
import { searchStudents } from "@/lib/sis/actions";
import type { DocumentLayerMapping, ParsedPsdMeta } from "@/lib/id/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export type DocTemplateOption = {
  id: string;
  name: string;
  kind: string;
  psdBlobUrl: string;
  layoutMode: string;
  layerMappingJson: DocumentLayerMapping;
  pageCount: number;
  pageWidthPx: number;
  pageHeightPx: number;
};

export type DocStudentOption = { id: string; studentId: string; firstName: string; lastName: string };

function newVerificationCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return btoa(String.fromCharCode(...bytes)).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 10).padEnd(10, "A");
}

export function IssueDocumentClient({ templates, initialStudent, canPickStudent }: { templates: DocTemplateOption[]; initialStudent: DocStudentOption | null; canPickStudent: boolean }) {
  const worker = usePsdWorker();
  const cardRef = useRef<IdCard3DHandle>(null);
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const [student, setStudent] = useState<DocStudentOption | null>(initialStudent);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<DocStudentOption[]>(initialStudent ? [initialStudent] : []);
  const [purpose, setPurpose] = useState("");
  const [pageUrls, setPageUrls] = useState<string[]>([]);
  const [pageCount, setPageCount] = useState(0);
  const [show3d, setShow3d] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<{ code: string; pdfUrl: string } | null>(null);
  const metaRef = useRef<ParsedPsdMeta | null>(null);
  const canvasesRef = useRef<HTMLCanvasElement[]>([]);
  const codeRef = useRef<string>("");
  const [firstCanvas, setFirstCanvas] = useState<HTMLCanvasElement | null>(null);

  const template = useMemo(() => templates.find((t) => t.id === templateId) ?? null, [templates, templateId]);

  async function ensureMeta(tpl: DocTemplateOption): Promise<ParsedPsdMeta> {
    if (metaRef.current && (metaRef.current as unknown as { _tpl?: string })._tpl === tpl.id) return metaRef.current;
    const res = await fetch(tpl.psdBlobUrl);
    const file = new File([await res.blob()], "document.psd", { type: "image/vnd.adobe.photoshop" });
    const meta = await worker.parse(file);
    (meta as unknown as { _tpl?: string })._tpl = tpl.id;
    metaRef.current = meta;
    return meta;
  }

  async function onSearch(q: string) {
    setSearch(q);
    if (!canPickStudent || q.trim().length < 2) return;
    const res = await searchStudents({ q, page: 1, pageSize: 10 });
    if (res.ok) setResults(res.data.rows as unknown as DocStudentOption[]);
  }

  async function compositeAll(): Promise<{ canvases: HTMLCanvasElement[]; values: Record<string, string | string[]>; rows: Record<string, string>[]; code: string }> {
    if (!template || !student) throw new Error("Pick a template and student first.");
    setBusy("Loading document data…");
    const dataRes = await getDocumentData(student.id, template.kind);
    if (!dataRes.ok) throw new Error(dataRes.error.message);
    const data = dataRes.data as { values: Record<string, string>; rows: Record<string, string>[]; student: Record<string, unknown> };
    const code = codeRef.current || newVerificationCode();
    codeRef.current = code;
    const values: Record<string, string | string[]> = { ...data.values, VERIFICATION_CODE: code };
    const meta = await ensureMeta(template);
    setBusy("Compositing pages…");
    const mapping = template.layerMappingJson;
    const slot = mapping["TABLE_SLOT"]?.layerName;
    const fieldsPerRow = Object.entries(mapping)
      .filter(([k]) => k.startsWith("TABLE_"))
      .map(([k, v]) => ({ field: k.slice("TABLE_".length), layerName: v.layerName }));
    const qr = await generateDocumentQr(code, window.location.origin).catch(() => null);
    const pageTotal = meta.pages?.length ?? 1;
    const canvases: HTMLCanvasElement[] = [];
    let offset = 0;
    for (let p = 0; p < pageTotal; p++) {
      const out = await compositeDocumentPage({
        meta,
        getBitmap: worker.getBitmap,
        mapping,
        values,
        imageBitmaps: qr ? { QR_CODE: qr, VERIFICATION_QR: qr } : undefined,
        tableData: slot && fieldsPerRow.length > 0 ? { rows: data.rows, slotLayerName: slot, fieldsPerRow, rowOffset: offset } : undefined,
        pageIndex: p,
        options: { includeRepeatingHeaders: p > 0 },
      });
      canvases.push(out.canvas);
      offset += out.consumedRows;
      if (out.remainingRows === 0) break;
    }
    // Overflow beyond declared pages: append continuation renders of the last page template.
    let guard = 0;
    while (offset < data.rows.length && slot && guard++ < 20 && pageTotal > 0) {
      const p = pageTotal - 1;
      const out = await compositeDocumentPage({
        meta,
        getBitmap: worker.getBitmap,
        mapping,
        values,
        imageBitmaps: qr ? { QR_CODE: qr, VERIFICATION_QR: qr } : undefined,
        tableData: { rows: data.rows, slotLayerName: slot, fieldsPerRow, rowOffset: offset },
        pageIndex: p,
        options: { includeRepeatingHeaders: true },
      });
      canvases.push(out.canvas);
      if (out.consumedRows === 0) break;
      offset += out.consumedRows;
    }
    canvasesRef.current = canvases;
    setFirstCanvas(canvases[0] ?? null);
    setPageUrls(canvases.map((c) => c.toDataURL("image/png")));
    setPageCount(canvases.length);
    return { canvases, values, rows: data.rows, code };
  }

  async function onPreview() {
    setError(null);
    setBusy("Compositing…");
    try {
      const { canvases } = await compositeAll();
      void canvases;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Composite failed.");
    } finally {
      setBusy(null);
    }
  }

  async function onIssue() {
    if (!template || !student) return;
    setError(null);
    setBusy("Issuing…");
    try {
      const composed = canvasesRef.current.length
        ? { canvases: canvasesRef.current, values: {} as Record<string, string | string[]>, rows: [] as Record<string, string>[], code: codeRef.current }
        : await compositeAll();
      const { canvases, values, rows, code } = composed;
      const info = await getDocumentUploadInfo(template.id, student.id);
      if (!info.ok) throw new Error(info.error.message);
      const urls: string[] = [];
      for (let i = 0; i < canvases.length; i++) {
        const blob = await new Promise<Blob>((resolve, reject) =>
          canvases[i]!.toBlob((b) => (b ? resolve(b) : reject(new Error("page export failed"))), "image/png"),
        );
        const pathname = `${info.data.pathnamePrefix}page-${i + 1}.png`;
        const uploaded = await upload(pathname, blob, {
          access: "public",
          contentType: "image/png",
          handleUploadUrl: info.data.handleUploadUrl,
          clientPayload: info.data.clientPayload,
        });
        urls.push(uploaded.url);
      }
      const res = await issueDocument(template.id, student.id, purpose || undefined, {
        pageBlobUrls: urls,
        snapshot: { values, rows },
        verificationCode: code,
      });
      if (!res.ok) throw new Error(res.error.message);
      setIssued({ code: res.data.verificationCode, pdfUrl: res.data.pdfUrl });
      toast.success("Document issued");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Issue failed (Blob token configured?).");
    } finally {
      setBusy(null);
    }
  }

  const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";

  return (
    <div className="space-y-4">
      <div className="grid gap-3 rounded-md border p-3 sm:grid-cols-3">
        <label className="block space-y-1 text-sm">Template
          <select className={selectCls} value={templateId} onChange={(e) => { setTemplateId(e.target.value); metaRef.current = null; setPageUrls([]); }}>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.kind.replace(/_/g, " ")})</option>)}
          </select>
        </label>
        <label className="block space-y-1 text-sm">Student
          {canPickStudent ? (
            <>
              <Input value={search} onChange={(e) => void onSearch(e.target.value)} placeholder="Search name/LRN/ID…" />
              {results.length > 0 && (
                <select className={selectCls} value={student?.id ?? ""} onChange={(e) => setStudent(results.find((r) => r.id === e.target.value) ?? null)}>
                  <option value="">Select…</option>
                  {results.map((s) => <option key={s.id} value={s.id}>{s.lastName}, {s.firstName} ({s.studentId})</option>)}
                </select>
              )}
            </>
          ) : (
            <Input value={student ? `${student.lastName}, ${student.firstName} (${student.studentId})` : ""} disabled />
          )}
        </label>
        <label className="block space-y-1 text-sm">Purpose<Input value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="For employment" /></label>
      </div>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {issued && (
        <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-800 dark:bg-green-950 dark:text-green-300" role="status">
          Issued. Verification code <code className="font-semibold">{issued.code}</code> — verify at /verify-doc/{issued.code}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy !== null || !template || !student} onClick={onPreview}>{busy ? `${busy}` : "Preview pages"}</Button>
        <Button disabled={busy !== null || !template || !student} onClick={onIssue}>Issue document</Button>
        {pageCount === 1 && (
          <label className="inline-flex items-center gap-1 text-sm">
            <input type="checkbox" checked={show3d} onChange={(e) => setShow3d(e.target.checked)} /> View in 3D
          </label>
        )}
      </div>

      {show3d && pageCount === 1 && firstCanvas && template ? (
        <div className="rounded-md border p-3">
          <IdCard3D
            ref={cardRef}
            frontCanvas={firstCanvas}
            backCanvas={null}
            geometry={{ widthPx: template.pageWidthPx, heightPx: template.pageHeightPx, cornerRadiusPx: 12, thicknessUnits: 0.02 }}
            autoRotate={false}
            flipped={false}
            onFlipRequest={() => undefined}
          />
        </div>
      ) : (
        <div className="space-y-3">
          {pageUrls.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src={src} alt={`Document page ${i + 1}`} className="w-full rounded border" />
          ))}
        </div>
      )}
    </div>
  );
}
