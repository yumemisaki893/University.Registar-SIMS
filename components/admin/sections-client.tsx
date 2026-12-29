"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createSection, deactivateSection } from "@/lib/enrollment/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type SectionRow = {
  id: string; subjectCode: string; termCode: string; sectionCode: string;
  instructor: string | null; room: string | null; capacity: number; enrolledCount: number; isActive: boolean;
  schedule: { day: string; start: string; end: string }[];
};

const DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
const selectCls =
  "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

export function SectionsClient({
  subjects,
  terms,
  sections,
}: {
  subjects: { id: string; code: string; title: string }[];
  terms: { id: string; code: string }[];
  sections: SectionRow[];
}) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [slots, setSlots] = useState<{ day: string; start: string; end: string }[]>([{ day: "MON", start: "08:00", end: "10:00" }]);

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
      createSection({
        subjectId: String(formData.get("subjectId")),
        termId: String(formData.get("termId")),
        sectionCode: String(formData.get("sectionCode")),
        instructor: String(formData.get("instructor") || "") || undefined,
        room: String(formData.get("room") || "") || undefined,
        scheduleJson: slots,
        capacity: Number(formData.get("capacity")),
      }),
    );
  }

  return (
    <div className="space-y-4">
      <form action={onCreate} className="grid gap-3 rounded-md border p-4 sm:grid-cols-3">
        <p className="font-semibold sm:col-span-3">Create section</p>
        <label className="block space-y-1 text-sm">
          Subject
          <select name="subjectId" required className={selectCls} defaultValue="">
            <option value="" disabled>Select…</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.title}</option>)}
          </select>
        </label>
        <label className="block space-y-1 text-sm">
          Term
          <select name="termId" required className={selectCls} defaultValue="">
            <option value="" disabled>Select…</option>
            {terms.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}
          </select>
        </label>
        <label className="block space-y-1 text-sm">Section code<Input name="sectionCode" required placeholder="A" /></label>
        <label className="block space-y-1 text-sm">Instructor<Input name="instructor" /></label>
        <label className="block space-y-1 text-sm">Room<Input name="room" /></label>
        <label className="block space-y-1 text-sm">Capacity<Input name="capacity" type="number" min={1} required /></label>
        <div className="space-y-2 sm:col-span-3">
          <p className="text-sm font-medium">Schedule</p>
          {slots.map((slot, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <select
                className={selectCls + " w-28"}
                value={slot.day}
                onChange={(e) => setSlots((ss) => ss.map((s, j) => (j === i ? { ...s, day: e.target.value } : s)))}
                aria-label="Day"
              >
                {DAYS.map((d) => <option key={d}>{d}</option>)}
              </select>
              <Input type="time" value={slot.start} className="w-32" aria-label="Start" onChange={(e) => setSlots((ss) => ss.map((s, j) => (j === i ? { ...s, start: e.target.value } : s)))} />
              <Input type="time" value={slot.end} className="w-32" aria-label="End" onChange={(e) => setSlots((ss) => ss.map((s, j) => (j === i ? { ...s, end: e.target.value } : s)))} />
              <Button type="button" size="sm" variant="ghost" onClick={() => setSlots((ss) => ss.filter((_, j) => j !== i))}>Remove</Button>
            </div>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={() => setSlots((ss) => [...ss, { day: "WED", start: "08:00", end: "10:00" }])}>
            Add slot
          </Button>
        </div>
        <div className="sm:col-span-3"><Button type="submit" disabled={busy}>Create section</Button></div>
      </form>

      {msg && <p className="text-sm text-muted-foreground">{msg}</p>}

      <div className="space-y-2">
        {sections.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{s.subjectCode} {s.sectionCode}</span>
            <span className="text-muted-foreground">
              {s.termCode} · {s.schedule.map((x) => `${x.day} ${x.start}–${x.end}`).join(", ")} · {s.enrolledCount}/{s.capacity}
            </span>
            {!s.isActive && <span className="text-destructive">INACTIVE</span>}
            <span className="ml-auto inline-flex gap-1">
              <a className="underline" href={`/admin/rosters/${s.id}`}>Roster</a>
              {s.isActive && (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => deactivateSection(s.id))}>Deactivate</Button>
              )}
            </span>
          </div>
        ))}
        {sections.length === 0 && <p className="text-sm text-muted-foreground">No sections yet.</p>}
      </div>
    </div>
  );
}
