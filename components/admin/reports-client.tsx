"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { exportEnrollmentExtract } from "@/lib/reports/hemis";
import { downloadText, toCsv } from "@/lib/reports/csv";
import { Button } from "@/components/ui/button";

export function ReportsClient({ terms, selectedTermId }: { terms: { id: string; code: string; label: string }[]; selectedTermId?: string }) {
  const router = useRouter();
  const [termId, setTermId] = useState(selectedTermId ?? terms[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const term = terms.find((t) => t.id === termId);
  const code = term?.code ?? "term";

  async function download(kind: "json" | "csv") {
    setBusy(true);
    setMsg(null);
    try {
      const payload = await exportEnrollmentExtract(termId);
      if (kind === "json") {
        downloadText(`hemis-${code}.json`, JSON.stringify(payload, null, 2), "application/json");
      } else {
        downloadText(`hemis-${code}-students.csv`, toCsv(payload.studentEnrollments));
        downloadText(`hemis-${code}-sections.csv`, toCsv(payload.subjectSections));
      }
      setMsg("Export downloaded and logged (report.hemis.export).");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Term"
          className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
          value={termId}
          onChange={(e) => {
            setTermId(e.target.value);
            router.replace(`/admin/reports?termId=${e.target.value}`);
          }}
        >
          {terms.map((t) => <option key={t.id} value={t.id}>{t.code} — {t.label}</option>)}
        </select>
        <Button disabled={busy || !termId} onClick={() => download("json")}>Download JSON</Button>
        <Button variant="outline" disabled={busy || !termId} onClick={() => download("csv")}>Download CSV</Button>
      </div>
      {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
      <p className="text-xs text-muted-foreground">
        Manual-upload artifact for the CHED HEMIS/HEIDA portal — no direct API submission. Each download is audit-logged.
      </p>
    </div>
  );
}
