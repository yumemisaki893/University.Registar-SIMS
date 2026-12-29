"use client";

import { useState } from "react";
import { exportDocumentLog } from "@/lib/documents/actions";
import { Button } from "@/components/ui/button";

export function DocumentLogExport() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          const res = await exportDocumentLog();
          setBusy(false);
          if (!res.ok) return setMsg(res.error.message);
          const blob = new Blob([res.data.csv], { type: "text/csv" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = res.data.filename;
          a.click();
          URL.revokeObjectURL(url);
          setMsg("Downloaded (audited report.documents.export).");
        }}
      >
        Export CSV
      </Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
