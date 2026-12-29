"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { overrideEnrollStudent } from "@/lib/enrollment/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type OverrideOption = { id: string; label: string };

export function OverrideClient({
  students,
  sections,
}: {
  students: OverrideOption[];
  sections: (OverrideOption & { termId: string })[];
}) {
  const router = useRouter();
  const [studentId, setStudentId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const selectCls =
    "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

  async function submit() {
    const section = sections.find((s) => s.id === sectionId);
    if (!section || !studentId) return setMsg("Pick a student and a section.");
    setBusy(true);
    setMsg(null);
    const res = await overrideEnrollStudent({ studentId, sectionIds: [sectionId], termId: section.termId, overrideReason: reason });
    setBusy(false);
    setMsg(res.ok ? "Override enrollment recorded (audited)." : res.error.message);
    if (res.ok) router.refresh();
  }

  return (
    <div className="grid gap-3 rounded-md border p-4 sm:grid-cols-2">
      <p className="font-semibold sm:col-span-2">Override enroll (Admin — bypasses window & prerequisites, still enforces capacity/conflicts)</p>
      <label className="block space-y-1 text-sm">
        Student
        <select className={selectCls} value={studentId} onChange={(e) => setStudentId(e.target.value)} defaultValue="">
          <option value="" disabled>Select student…</option>
          {students.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </label>
      <label className="block space-y-1 text-sm">
        Section
        <select className={selectCls} value={sectionId} onChange={(e) => setSectionId(e.target.value)} defaultValue="">
          <option value="" disabled>Select section…</option>
          {sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </label>
      <label className="block space-y-1 text-sm sm:col-span-2">
        Override reason (mandatory, audited)
        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. late enrollment approved by Dean…" />
      </label>
      <div className="sm:col-span-2">
        <Button disabled={busy} onClick={submit}>{busy ? "Saving…" : "Override enroll"}</Button>
        {msg && <span className="ml-2 text-sm text-muted-foreground">{msg}</span>}
      </div>
    </div>
  );
}
