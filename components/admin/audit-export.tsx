"use client";

import { useState } from "react";
import { exportAudit, type AuditFilter } from "@/lib/audit/explorer";
import { Button } from "@/components/ui/button";

export function AuditExportButtons({ filter }: { filter: AuditFilter }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function go(kind: "csv" | "json") {
    setBusy(true);
    setMsg(null);
    const res = await exportAudit(kind, filter);
    setBusy(false);
    if (!res.ok || !res.content || !res.filename) return setMsg(res.error ?? "Export failed.");
    const blob = new Blob([res.content], { type: kind === "json" ? "application/json" : "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = res.filename;
    a.click();
    URL.revokeObjectURL(url);
    setMsg("Export downloaded (audited).");
  }

  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" variant="outline" disabled={busy} onClick={() => go("csv")}>Download CSV</Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => go("json")}>Download JSON</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
