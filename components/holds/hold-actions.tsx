"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createHold, releaseHold } from "@/lib/holds/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function CreateHoldForm({ studentId }: { studentId: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";

  async function onSubmit(formData: FormData) {
    setBusy(true);
    setMsg(null);
    const blocks = String(formData.get("blocks") || "").split(",").map((s) => s.trim()).filter(Boolean);
    const res = await createHold(studentId, {
      type: String(formData.get("type")),
      reason: String(formData.get("reason")),
      severity: String(formData.get("severity")),
      blocks,
    });
    setBusy(false);
    setMsg(res.ok ? "Hold created." : res.error.message);
    if (res.ok) router.refresh();
  }

  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-4">
      <p className="font-semibold sm:col-span-4">Create hold (Admin)</p>
      <label className="block space-y-1 text-sm">Type
        <select name="type" className={selectCls} defaultValue="FINANCIAL">
          <option>FINANCIAL</option><option>LIBRARY</option><option>DISCIPLINARY</option><option>MEDICAL</option><option>ADMINISTRATIVE</option><option>ACADEMIC</option>
        </select>
      </label>
      <label className="block space-y-1 text-sm">Severity
        <select name="severity" className={selectCls} defaultValue="BLOCKING">
          <option>BLOCKING</option><option>WARNING</option>
        </select>
      </label>
      <label className="block space-y-1 text-sm">Blocks (comma list)<Input name="blocks" defaultValue="enrollment,documents,graduation,id" /></label>
      <label className="block space-y-1 text-sm">Reason<Input name="reason" required /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-4">{msg}</p>}
      <div className="sm:col-span-4"><Button type="submit" size="sm" disabled={busy}>{busy ? "Creating…" : "Create hold"}</Button></div>
    </form>
  );
}

export function ReleaseHoldButton({ holdId }: { holdId: string }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Release reason (required)" className="w-48" aria-label="Release reason" />
      <Button
        size="sm"
        variant="outline"
        onClick={async () => {
          const res = await releaseHold(holdId, reason);
          setMsg(res.ok ? "Released." : res.error.message);
          if (res.ok) router.refresh();
        }}
      >
        Release
      </Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
