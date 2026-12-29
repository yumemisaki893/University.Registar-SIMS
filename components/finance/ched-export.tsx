"use client";

import { useState } from "react";
import { generateTESLiquidationReport } from "@/lib/finance/ched";
import { downloadText, toCsv } from "@/lib/reports/csv";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ChedExportButtons({ academicYear }: { academicYear?: string }) {
  const [ay, setAy] = useState(academicYear ?? `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function go(kind: "json" | "csv") {
    setBusy(true);
    setMsg(null);
    try {
      const payload = await generateTESLiquidationReport(ay);
      if (kind === "json") downloadText(`tes-liquidation-${ay}.json`, JSON.stringify(payload, null, 2), "application/json");
      else downloadText(`tes-liquidation-${ay}.csv`, toCsv(payload.rows));
      setMsg(`Exported ${payload.totalBeneficiaries} beneficiaries (audited report.ched.liquidation.export).`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Input value={ay} onChange={(e) => setAy(e.target.value)} className="w-36" aria-label="Academic year" />
      <Button size="sm" disabled={busy} onClick={() => go("json")}>Export liquidation JSON</Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => go("csv")}>Export liquidation CSV</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
