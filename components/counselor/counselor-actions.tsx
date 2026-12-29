"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { linkIntervention, logIntervention, resolveAlert } from "@/lib/warnings/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ResolveAlertForm({ alertId }: { alertId: string }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Resolution note" className="w-52" aria-label="Resolution note" />
      <Button size="sm" onClick={async () => { const r = await resolveAlert(alertId, { resolutionNote: note }); setMsg(r.ok ? "Resolved." : r.error.message); if (r.ok) router.refresh(); }}>Resolve</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function LogInterventionForm({ studentId }: { studentId: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";
  async function onSubmit(formData: FormData) {
    const res = await logIntervention(
      studentId,
      String(formData.get("type")),
      String(formData.get("notes") || "") || undefined,
      String(formData.get("scheduledAt") || "") || undefined,
    );
    setMsg(res.ok ? "Intervention logged." : res.error.message);
    if (res.ok) router.refresh();
  }
  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-4">
      <p className="font-semibold sm:col-span-4">Log intervention</p>
      <label className="block space-y-1 text-sm">Type
        <select name="type" className={selectCls} defaultValue="ADVISER_MEETING">
          {["ADVISER_MEETING", "PARENT_CONFERENCE", "COUNSELING", "TUTORING", "REFERRAL", "FOLLOW_UP", "OTHER"].map((t) => <option key={t}>{t}</option>)}
        </select>
      </label>
      <label className="block space-y-1 text-sm">Scheduled<Input name="scheduledAt" type="datetime-local" /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Notes<Input name="notes" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-4">{msg}</p>}
      <div className="sm:col-span-4"><Button type="submit" size="sm">Log intervention</Button></div>
    </form>
  );
}

export function LinkInterventionButton({ alertId, interventionId }: { alertId: string; interventionId: string }) {
  const router = useRouter();
  return (
    <Button size="sm" variant="ghost" onClick={async () => { const r = await linkIntervention(alertId, interventionId); if (r.ok) router.refresh(); }}>
      Link latest intervention
    </Button>
  );
}
