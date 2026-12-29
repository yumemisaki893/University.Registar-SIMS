"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { upload } from "@vercel/blob/client";
import { cancelIdBatch, downloadBatchZip, finalizeBatchItem, getIdBatch, processIdBatch, type BatchWorkItem } from "@/lib/id/batch";
import { usePsdWorker } from "@/lib/psd/usePsdWorker";
import { compositeCardSide, geometryForMeta } from "@/lib/id/composite";
import { generateStudentQr } from "@/lib/id/qr";
import type { LayerMapping, ParsedPsdMeta } from "@/lib/id/types";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

type BatchShape = {
  id: string; status: string; totalCount: number; completedCount: number; failedCount: number;
  templateId: string;
  items: { id: string; studentId: string; status: string; error: string | null; student: { studentId: string; firstName: string; lastName: string } | null }[];
};

async function bitmapFromUrl(url: string): Promise<ImageBitmap | null> {
  try {
    const res = await fetch(url);
    return await createImageBitmap(await res.blob());
  } catch {
    return null;
  }
}

export function BatchRunner({ batchId, template }: { batchId: string; template: { id: string; name: string; psdBlobUrl: string; layoutMode: "CARD_ONLY" | "MOCKUP" | "PAGE"; cardMaskLayerName: string | null; layerMappingJson: LayerMapping; backLayerCount: number } }) {
  const router = useRouter();
  const worker = usePsdWorker();
  const [batch, setBatch] = useState<BatchShape | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const metaRef = useRef<ParsedPsdMeta | null>(null);
  const abortRef = useRef(false);

  const refresh = useCallback(async () => {
    const res = await getIdBatch(batchId);
    if (res.ok) setBatch(res.data as unknown as BatchShape);
    return res.ok ? (res.data as unknown as BatchShape) : null;
  }, [batchId]);

  useEffect(() => {
    // Initial fetch on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  async function ensureMeta(): Promise<ParsedPsdMeta> {
    if (metaRef.current) return metaRef.current;
    const res = await fetch(template.psdBlobUrl);
    const file = new File([await res.blob()], "template.psd", { type: "image/vnd.adobe.photoshop" });
    const meta = await worker.parse(file);
    metaRef.current = meta;
    return meta;
  }

  async function processItem(item: BatchWorkItem) {
    const meta = await ensureMeta();
    const student = item.studentSnapshot as {
      id: string; studentId: string; lrn: string; firstName: string; middleName?: string | null; lastName: string;
      suffix?: string | null; program: string; yearLevel: number; photoUrl?: string | null; publicVerifyToken?: string | null;
    };
    const now = new Date();
    const values: Record<string, string> = {
      STUDENT_NAME: [student.firstName, student.middleName, student.lastName, student.suffix].filter(Boolean).join(" "),
      STUDENT_ID: student.studentId,
      LRN: student.lrn,
      PROGRAM: student.program,
      YEAR_LEVEL: `Year ${student.yearLevel}`,
      ISSUE_DATE: now.toISOString().slice(0, 10),
      VALID_UNTIL: new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    };
    const layoutMode = (template.layoutMode === "MOCKUP" ? "MOCKUP" : "CARD_ONLY") as "CARD_ONLY" | "MOCKUP";
    const geo = geometryForMeta(meta, layoutMode, template.cardMaskLayerName);
    const photoBitmap = student.photoUrl ? await bitmapFromUrl(student.photoUrl) : null;
    const qrBitmap = template.layerMappingJson.QR_CODE
      ? await generateStudentQr(student.id, student.publicVerifyToken).catch(() => null)
      : null;
    const base = {
      meta, getBitmap: worker.getBitmap, mapping: template.layerMappingJson, values,
      photoBitmap: photoBitmap ?? undefined, qrBitmap: qrBitmap ?? undefined,
      cardGeometry: geo, layoutMode, cardMaskLayerName: template.cardMaskLayerName,
    };
    const front = await compositeCardSide({ ...base, side: "front" });
    const frontBlob = await new Promise<Blob>((resolve, reject) =>
      front.canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("front export failed"))), "image/png"),
    );
    let backBlob: Blob | undefined;
    const hasBack = template.backLayerCount > 0 || meta.layers.some((l) => l.name.startsWith("back/"));
    if (hasBack) {
      const back = await compositeCardSide({ ...base, side: "back" });
      backBlob = await new Promise<Blob>((resolve, reject) =>
        back.canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("back export failed"))), "image/png"),
      );
    }
    const up = async (blob: Blob, kind: "front" | "back") => {
      const pathname = `${item.upload.pathnamePrefix}${kind}-${Date.now()}.png`;
      const result = await upload(pathname, blob, {
        access: "public",
        contentType: "image/png",
        handleUploadUrl: item.upload.handleUploadUrl,
        clientPayload: item.upload.clientPayload,
      });
      return result.url;
    };
    const frontUrl = await up(frontBlob, "front");
    const backUrl = backBlob ? await up(backBlob, "back") : undefined;
    const fin = await finalizeBatchItem(item.batchItemId, frontUrl, backUrl);
    if (!fin.ok) throw new Error(fin.error.message);
  }

  async function runLoop() {
    setRunning(true);
    setError(null);
    abortRef.current = false;
    try {
      for (;;) {
        if (abortRef.current) break;
        const res = await processIdBatch(batchId);
        if (!res.ok) throw new Error(res.error.message);
        if (res.data.done || res.data.items.length === 0) break;
        for (const item of res.data.items) {
          if (abortRef.current) break;
          const snap = item.studentSnapshot as { studentId?: string };
          setProgress(`Processing ${snap.studentId ?? item.studentId}…`);
          try {
            await processItem(item);
          } catch (err) {
            // finalizeBatchItem marks failures server-side where possible;
            // composite/upload failures are surfaced here and counted via refresh.
            setError(err instanceof Error ? err.message : "Item failed.");
          }
          await refresh();
        }
      }
      await refresh();
      toast.success("Batch run finished");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Batch run failed.");
    } finally {
      setRunning(false);
      setProgress("");
    }
  }

  async function onZip() {
    const res = await downloadBatchZip(batchId);
    if (!res.ok) return setError(res.error.message);
    const bytes = Uint8Array.from(atob(res.data.base64), (c) => c.charCodeAt(0));
    const blob = new Blob([bytes], { type: "application/zip" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = res.data.filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  const pct = batch && batch.totalCount > 0 ? Math.round(((batch.completedCount + batch.failedCount) / batch.totalCount) * 100) : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm">
          {batch ? `${batch.completedCount + batch.failedCount}/${batch.totalCount} resolved (${pct}%)` : "Loading…"}
        </span>
        <span className="ml-auto inline-flex gap-2">
          {!running && batch && (batch.status === "QUEUED" || batch.status === "PROCESSING") && (
            <Button onClick={runLoop}>Run batch</Button>
          )}
          {running && <Button variant="outline" onClick={() => { abortRef.current = true; }}>Stop after current item</Button>}
          <Button variant="outline" onClick={onZip} disabled={!batch || batch.completedCount === 0}>Download all as ZIP</Button>
          <Button variant="destructive" disabled={!batch || batch.status === "COMPLETED" || batch.status === "CANCELLED"} onClick={async () => { const r = await cancelIdBatch(batchId); if (r.ok) { await refresh(); router.refresh(); } }}>
            Cancel batch
          </Button>
        </span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
      </div>
      {progress && <p className="text-sm text-muted-foreground">{progress}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {batch && (
        <div className="space-y-1 text-sm">
          {batch.items.filter((i) => i.status === "FAILED").map((i) => (
            <p key={i.id} className="text-destructive">{i.student?.studentId ?? i.studentId}: {i.error ?? "failed"}</p>
          ))}
        </div>
      )}
    </div>
  );
}
