"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Settings2 } from "lucide-react";
import { updateEnrollmentFlowchart } from "@/lib/enrollment/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

/**
 * Registrar/ICT-only management panel for the student-facing enrollment
 * flowchart. Rendered (server-gated) above the flowchart on /enroll.
 */
export function FlowchartManager({
  termId,
  initial,
}: {
  termId: string;
  initial: { enabled: boolean; title: string | null; note: string | null };
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initial.title ?? "");
  const [note, setNote] = useState(initial.note ?? "");
  const [enabled, setEnabled] = useState(initial.enabled);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setMsg(null);
    const res = await updateEnrollmentFlowchart(termId, { enabled, title, note });
    setBusy(false);
    if (!res.ok) return setMsg(res.error.message);
    toast.success("Enrollment flowchart updated");
    router.refresh();
  }

  return (
    <section aria-label="Manage enrollment flowchart" className="space-y-3 rounded-md border border-dashed p-4">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <Settings2 className="size-4" aria-hidden /> Manage flowchart{" "}
        <span className="font-normal text-muted-foreground">(Registrar / ICT only)</span>
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-sm">
          Heading
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Enrollment process" maxLength={80} />
        </label>
        <label className="block space-y-1 text-sm">
          Guidance note
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Complete all steps before the deadline." maxLength={300} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-2 text-sm">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="size-4 accent-primary" />
          Show flowchart to students
        </label>
        <Button type="button" size="sm" disabled={busy} onClick={() => void save()}>
          {busy ? "Saving…" : "Save flowchart settings"}
        </Button>
        {!enabled && <Badge variant="warning">Hidden from students</Badge>}
      </div>
      {msg && (
        <p role="alert" className="text-sm text-destructive">
          {msg}
        </p>
      )}
    </section>
  );
}
