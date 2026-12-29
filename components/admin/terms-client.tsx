"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { closeEnrollmentWindow, createTerm, openEnrollmentWindow, setActiveTerm } from "@/lib/enrollment/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type TermRow = {
  id: string; code: string; label: string; academicYear: string; semester: string;
  active: boolean; enrollmentOpen: boolean;
  window: { opensAt: string; closesAt: string; maxUnits: number; minUnits: number } | null;
};

export function TermsClient({ terms }: { terms: TermRow[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<{ ok: boolean; error?: { message: string } }>) {
    setBusy(true);
    setMsg(null);
    const res = await fn();
    setBusy(false);
    setMsg(res.ok ? "Done." : res.error?.message ?? "Failed.");
    if (res.ok) router.refresh();
  }

  async function onCreate(formData: FormData) {
    await run(() =>
      createTerm({
        code: String(formData.get("code")),
        label: String(formData.get("label")),
        academicYear: String(formData.get("academicYear")),
        semester: String(formData.get("semester")),
        startDate: new Date(String(formData.get("startDate"))).toISOString(),
        endDate: new Date(String(formData.get("endDate"))).toISOString(),
      }),
    );
  }

  return (
    <div className="space-y-4">
      <form action={onCreate} className="grid gap-3 rounded-md border p-4 sm:grid-cols-3">
        <p className="font-semibold sm:col-span-3">Create term</p>
        <label className="block space-y-1 text-sm">Code<Input name="code" required placeholder="2026-1" /></label>
        <label className="block space-y-1 text-sm">Label<Input name="label" required placeholder="First Semester AY 2026-2027" /></label>
        <label className="block space-y-1 text-sm">Academic year<Input name="academicYear" required placeholder="2026-2027" /></label>
        <label className="block space-y-1 text-sm">
          Semester
          <select name="semester" className="flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm" defaultValue="FIRST">
            <option>FIRST</option><option>SECOND</option><option>SUMMER</option>
          </select>
        </label>
        <label className="block space-y-1 text-sm">Start<Input name="startDate" type="date" required /></label>
        <label className="block space-y-1 text-sm">End<Input name="endDate" type="date" required /></label>
        <div className="sm:col-span-3"><Button type="submit" disabled={busy}>Create term</Button></div>
      </form>

      {msg && <p className="text-sm text-muted-foreground">{msg}</p>}

      <div className="space-y-2">
        {terms.map((t) => (
          <div key={t.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{t.code}</span>
            <span className="text-muted-foreground">{t.label}</span>
            {t.active && <span className="rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">ACTIVE</span>}
            {t.enrollmentOpen && <span className="rounded-full bg-secondary px-2 py-0.5 text-xs">WINDOW OPEN</span>}
            <span className="ml-auto inline-flex gap-1">
              <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => setActiveTerm(t.id))}>Set active</Button>
              <WindowControls term={t} onRun={run} busy={busy} />
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => closeEnrollmentWindow(t.id))}>Close window</Button>
            </span>
          </div>
        ))}
        {terms.length === 0 && <p className="text-sm text-muted-foreground">No terms yet.</p>}
      </div>
    </div>
  );
}

function WindowControls({ term, onRun, busy }: { term: TermRow; onRun: (fn: () => Promise<{ ok: boolean; error?: { message: string } }>) => Promise<void>; busy: boolean }) {
  const [open, setOpen] = useState(false);
  if (!open) return <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Open window…</Button>;
  return (
    <form
      className="inline-flex flex-wrap items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        void onRun(() =>
          openEnrollmentWindow(term.id, {
            termId: term.id,
            opensAt: new Date(String(fd.get("opensAt"))).toISOString(),
            closesAt: new Date(String(fd.get("closesAt"))).toISOString(),
            maxUnits: Number(fd.get("maxUnits") || 24),
            minUnits: Number(fd.get("minUnits") || 12),
          }),
        );
      }}
    >
      <Input name="opensAt" type="datetime-local" required aria-label="Opens at" />
      <Input name="closesAt" type="datetime-local" required aria-label="Closes at" />
      <Input name="maxUnits" type="number" defaultValue={24} className="w-20" aria-label="Max units" />
      <Input name="minUnits" type="number" defaultValue={12} className="w-20" aria-label="Min units" />
      <Button type="submit" size="sm" disabled={busy}>Open</Button>
    </form>
  );
}
