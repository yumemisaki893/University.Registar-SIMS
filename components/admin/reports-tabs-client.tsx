"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { exportGraduateExtract, exportProgramExtract } from "@/lib/reports/hemis";
import { downloadText, toCsv } from "@/lib/reports/csv";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function HeidaExport({ termId }: { termId?: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function go(kind: "json" | "csv") {
    if (!termId) return;
    setBusy(true);
    setMsg(null);
    try {
      const payload = await exportProgramExtract(termId);
      if (kind === "json") downloadText(`heida-${payload.term?.code ?? "term"}.json`, JSON.stringify(payload, null, 2), "application/json");
      else downloadText(`heida-${payload.term?.code ?? "term"}.csv`, toCsv(payload.programRows));
      setMsg("Downloaded (audited as report.heida.export).");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" disabled={busy || !termId} onClick={() => go("json")}>Download JSON</Button>
      <Button size="sm" variant="outline" disabled={busy || !termId} onClick={() => go("csv")}>Download CSV</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function GraduatesExport() {
  const router = useRouter();
  const [year, setYear] = useState(`${new Date().getFullYear()}-${new Date().getFullYear() + 1}`);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function go(kind: "json" | "csv") {
    setBusy(true);
    setMsg(null);
    try {
      const payload = await exportGraduateExtract(year);
      if (kind === "json") downloadText(`graduates-${year}.json`, JSON.stringify(payload, null, 2), "application/json");
      else downloadText(`graduates-${year}.csv`, toCsv(payload.graduates));
      setMsg(`Downloaded ${payload.graduates.length} graduate(s) (audited).`);
      router.replace(`/admin/reports?tab=graduates&ay=${year}`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Input value={year} onChange={(e) => setYear(e.target.value)} className="w-36" aria-label="Academic year" placeholder="2026-2027" />
      <Button size="sm" disabled={busy} onClick={() => go("json")}>Download JSON</Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => go("csv")}>Download CSV</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
