"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { evaluateTransferCredit, submitTransferCredit } from "@/lib/transfer/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function SubmitTransferForm({ students, subjects }: { students: { id: string; label: string }[]; subjects: { id: string; code: string; title: string }[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";

  async function onSubmit(formData: FormData) {
    setBusy(true);
    setMsg(null);
    const res = await submitTransferCredit({
      studentId: String(formData.get("studentId")),
      externalInstitution: String(formData.get("externalInstitution")),
      externalSubjectCode: String(formData.get("externalSubjectCode")),
      externalSubjectTitle: String(formData.get("externalSubjectTitle")),
      externalUnits: Number(formData.get("externalUnits")),
      externalGrade: String(formData.get("externalGrade")),
      externalSchoolYear: String(formData.get("externalSchoolYear")),
      mappedSubjectId: String(formData.get("mappedSubjectId") || "") || undefined,
      documentBlobUrl: String(formData.get("documentBlobUrl") || "") || undefined,
    });
    setBusy(false);
    setMsg(res.ok ? "Transfer credit submitted." : res.error.message);
    if (res.ok) router.refresh();
  }

  return (
    <form action={onSubmit} className="grid gap-3 rounded-md border p-4 sm:grid-cols-3">
      <p className="font-semibold sm:col-span-3">Submit transfer credit</p>
      <label className="block space-y-1 text-sm">Student
        <select name="studentId" required className={selectCls} defaultValue="">
          <option value="" disabled>Select…</option>
          {students.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </label>
      <label className="block space-y-1 text-sm">External institution<Input name="externalInstitution" required /></label>
      <label className="block space-y-1 text-sm">External subject code<Input name="externalSubjectCode" required /></label>
      <label className="block space-y-1 text-sm">External subject title<Input name="externalSubjectTitle" required /></label>
      <label className="block space-y-1 text-sm">External units<Input name="externalUnits" type="number" min={1} required /></label>
      <label className="block space-y-1 text-sm">External grade<Input name="externalGrade" required placeholder="1.50 / PASS" /></label>
      <label className="block space-y-1 text-sm">External school year<Input name="externalSchoolYear" required placeholder="2024-2025" /></label>
      <label className="block space-y-1 text-sm">Mapped local subject (optional at submit)
        <select name="mappedSubjectId" className={selectCls} defaultValue="">
          <option value="">— none yet —</option>
          {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.title}</option>)}
        </select>
      </label>
      <label className="block space-y-1 text-sm">Scanned TOR URL (optional)<Input name="documentBlobUrl" placeholder="https://…" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" disabled={busy}>{busy ? "Submitting…" : "Submit transfer credit"}</Button></div>
    </form>
  );
}

export function EvaluateTransferForm({ id, subjects, canEvaluate }: { id: string; subjects: { id: string; code: string; title: string }[]; canEvaluate: boolean }) {
  const router = useRouter();
  const [mappedSubjectId, setMappedSubjectId] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!canEvaluate) return <span className="text-xs text-muted-foreground">Registrar evaluation only</span>;

  async function act(status: "APPROVED" | "REJECTED") {
    setBusy(true);
    setMsg(null);
    const res = await evaluateTransferCredit(id, { status, mappedSubjectId: mappedSubjectId || undefined, evaluationNote: note || undefined });
    setBusy(false);
    setMsg(res.ok ? "Evaluated." : res.error.message);
    if (res.ok) router.refresh();
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <select value={mappedSubjectId} onChange={(e) => setMappedSubjectId(e.target.value)} className="h-9 rounded-md border border-input bg-transparent px-2 text-sm" aria-label="Mapped subject">
        <option value="">Mapped subject…</option>
        {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.title}</option>)}
      </select>
      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Evaluation note" className="w-44" aria-label="Evaluation note" />
      <Button size="sm" disabled={busy} onClick={() => act("APPROVED")}>Approve</Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => act("REJECTED")}>Reject</Button>
      {msg && <span className="text-xs text-destructive">{msg}</span>}
    </span>
  );
}
