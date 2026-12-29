"use client";

import { useState } from "react";
import { getTranscriptHtml } from "@/lib/enrollment/actions";
import { Button } from "@/components/ui/button";

export function TranscriptButton({ studentId }: { studentId: string }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onClick() {
    setError(null);
    setBusy(true);
    try {
      const res = await getTranscriptHtml(studentId);
      if (!res.ok) return setError(res.error.message);
      const blob = new Blob([res.data.html], { type: "text/html" });
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transcript failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <Button type="button" variant="outline" size="sm" onClick={onClick} disabled={busy}>
        {busy ? "Preparing…" : "Print unofficial transcript"}
      </Button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </span>
  );
}
