"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { setGrade } from "@/lib/enrollment/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Inline grade editor (enabled by server page only when term ended + status ENROLLED). */
export function GradeCell({ enrollmentId, grade }: { enrollmentId: string; grade: string | null }) {
  const router = useRouter();
  const [value, setValue] = useState(grade ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setMsg(null);
    const res = await setGrade(enrollmentId, value.trim().toUpperCase());
    setBusy(false);
    setMsg(res.ok ? "Saved" : res.error.message);
    if (res.ok) router.refresh();
  }

  return (
    <span className="inline-flex items-center gap-1">
      <Input value={value} onChange={(e) => setValue(e.target.value)} className="w-20" placeholder="1.00" aria-label="Grade" />
      <Button size="sm" variant="outline" disabled={busy || !value.trim()} onClick={save}>Set</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
