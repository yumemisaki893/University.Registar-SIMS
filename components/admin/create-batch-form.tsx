"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createIdBatch } from "@/lib/id/batch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function CreateBatchForm({
  templates,
  terms,
}: {
  templates: { id: string; name: string; isDefault: boolean }[];
  terms: { id: string; code: string }[];
}) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(formData: FormData) {
    setBusy(true);
    setMsg(null);
    const res = await createIdBatch(String(formData.get("templateId")), {
      q: String(formData.get("q") || ""),
      program: String(formData.get("program") || "") || undefined,
      yearLevel: formData.get("yearLevel") ? Number(formData.get("yearLevel")) : undefined,
      status: String(formData.get("status") || "") || undefined,
      page: 1,
      pageSize: 10,
    }, String(formData.get("termId") || "") || undefined);
    setBusy(false);
    if (!res.ok) return setMsg(res.error.message);
    router.push(`/admin/ids/batches/${res.data.batchId}`);
    router.refresh();
  }

  const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";

  return (
    <form action={onSubmit} className="grid max-w-2xl gap-3 rounded-md border p-4 sm:grid-cols-2">
      <label className="block space-y-1 text-sm">Template
        <select name="templateId" required className={selectCls} defaultValue={templates.find((t) => t.isDefault)?.id ?? ""}>
          {templates.map((t) => <option key={t.id} value={t.id}>{t.name}{t.isDefault ? " (default)" : ""}</option>)}
        </select>
      </label>
      <label className="block space-y-1 text-sm">Term (optional)
        <select name="termId" className={selectCls} defaultValue="">
          <option value="">— none —</option>
          {terms.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}
        </select>
      </label>
      <label className="block space-y-1 text-sm">Search (name/LRN/ID)<Input name="q" /></label>
      <label className="block space-y-1 text-sm">Program<Input name="program" /></label>
      <label className="block space-y-1 text-sm">Year level
        <select name="yearLevel" className={selectCls} defaultValue="">
          <option value="">Any</option>
          {[1, 2, 3, 4, 5, 6].map((y) => <option key={y} value={y}>Year {y}</option>)}
        </select>
      </label>
      <label className="block space-y-1 text-sm">Status
        <select name="status" className={selectCls} defaultValue="">
          <option value="">Any</option>
          <option>ACTIVE</option><option>INACTIVE</option><option>GRADUATED</option>
        </select>
      </label>
      {msg && <p role="alert" className="text-sm text-destructive sm:col-span-2">{msg}</p>}
      <div className="sm:col-span-2"><Button type="submit" disabled={busy}>{busy ? "Creating…" : "Create batch (materializes student list)"}</Button></div>
    </form>
  );
}
