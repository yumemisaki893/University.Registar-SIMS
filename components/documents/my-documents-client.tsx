"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { getDocumentPdfBytes, requestDocument } from "@/lib/documents/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export function RequestDocumentForm() {
  const router = useRouter();
  const [kind, setKind] = useState("TRANSCRIPT_OF_RECORDS");
  const [purpose, setPurpose] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <div className="flex flex-wrap items-end gap-2 rounded-md border p-3">
      <label className="block space-y-1 text-sm">Document kind
        <select className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="TRANSCRIPT_OF_RECORDS">Transcript of Records</option>
          <option value="DIPLOMA">Diploma</option>
          <option value="CERTIFICATE_OF_ENROLLMENT">Certificate of Enrollment</option>
          <option value="CERTIFICATE_OF_GRADES">Certificate of Grades</option>
          <option value="CERTIFICATE_OF_COMPLETION">Certificate of Completion</option>
        </select>
      </label>
      <label className="block space-y-1 text-sm">Purpose<Input value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="For employment" /></label>
      <Button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          const res = await requestDocument(kind, purpose || undefined);
          setBusy(false);
          setMsg(res.ok ? "Request submitted — the Registrar has been notified." : res.error.message);
          if (res.ok) { toast.success("Document requested"); router.refresh(); }
        }}
      >
        Request transcript/document
      </Button>
      {msg && <span className="text-sm text-muted-foreground">{msg}</span>}
    </div>
  );
}

export function DownloadPdfButton({ documentId, filename }: { documentId: string; filename: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const res = await getDocumentPdfBytes(documentId);
        setBusy(false);
        if (!res.ok) { toast.error(res.error.message); return; }
        const bytes = Uint8Array.from(atob(res.data.base64), (c) => c.charCodeAt(0));
        const blob = new Blob([bytes], { type: "application/pdf" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = res.data.filename || filename;
        a.click();
        URL.revokeObjectURL(url);
      }}
    >
      {busy ? "Loading…" : "Download PDF"}
    </Button>
  );
}
