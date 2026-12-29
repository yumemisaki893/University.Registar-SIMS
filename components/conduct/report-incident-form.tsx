"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { reportIncident } from "@/lib/conduct/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ReportIncidentForm({ students }: { students: { id: string; label: string }[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";

  async function onSubmit(formData: FormData) {
    const witnessName = String(formData.get("witnessName") || "");
    const res = await reportIncident({
      studentId: String(formData.get("studentId")),
      category: String(formData.get("category")),
      severity: String(formData.get("severity")),
      description: String(formData.get("description")),
      occurredAt: new Date(String(formData.get("occurredAt"))).toISOString(),
      location: String(formData.get("location") || "") || undefined,
      witnesses: witnessName ? [{ name: witnessName, statement: String(formData.get("witnessStatement") || "") || undefined }] : undefined,
    });
    setMsg(res.ok ? "Incident reported." : res.error.message);
    if (res.ok) router.refresh();
  }

  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-3">
      <p className="font-semibold sm:col-span-3">Report incident (any authenticated user)</p>
      <label className="block space-y-1 text-sm">Student<select name="studentId" required className={selectCls} defaultValue="">{students.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Category<select name="category" className={selectCls} defaultValue="BULLYING">{["ACADEMIC_DISHONESTY", "BULLYING", "CYBERBULLYING", "HAZING", "DRUG_OFFENSE", "ALCOHOL_OFFENSE", "PROPERTY_DAMAGE", "PHYSICAL_ALTERCATION", "THEFT", "CHEATING", "NON_COMPLIANCE", "OTHER"].map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Severity<select name="severity" className={selectCls} defaultValue="MODERATE">{["MINOR", "MODERATE", "SERIOUS", "CRITICAL"].map((s) => <option key={s}>{s}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Occurred at<Input name="occurredAt" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">Location<Input name="location" /></label>
      <label className="block space-y-1 text-sm">Witness name<Input name="witnessName" /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Description<textarea name="description" required rows={3} className="w-full rounded-md border border-input bg-transparent px-2 py-1 text-sm" /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Witness statement<Input name="witnessStatement" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Report incident</Button></div>
    </form>
  );
}
