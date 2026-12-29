"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { updateAlumniRecord } from "@/lib/alumni/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export function AlumniForm({ studentId, initial }: { studentId: string; initial: { currentEmail: string | null; currentPhone: string | null; currentAddress: string | null; employer: string | null; jobTitle: string | null; consentToContact: boolean } }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(formData: FormData) {
    setBusy(true);
    setMsg(null);
    const res = await updateAlumniRecord(studentId, {
      currentEmail: String(formData.get("currentEmail") || "") || undefined,
      currentPhone: String(formData.get("currentPhone") || "") || undefined,
      currentAddress: String(formData.get("currentAddress") || "") || undefined,
      employer: String(formData.get("employer") || "") || undefined,
      jobTitle: String(formData.get("jobTitle") || "") || undefined,
      consentToContact: formData.get("consentToContact") === "on",
    });
    setBusy(false);
    if (!res.ok) return setMsg(res.error.message);
    toast.success("Alumni record updated");
    router.refresh();
  }

  return (
    <form action={onSubmit} className="grid max-w-xl gap-3 rounded-md border p-4 sm:grid-cols-2">
      <label className="block space-y-1 text-sm">Current email<Input name="currentEmail" type="email" defaultValue={initial.currentEmail ?? ""} /></label>
      <label className="block space-y-1 text-sm">Current phone<Input name="currentPhone" defaultValue={initial.currentPhone ?? ""} /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Current address<Input name="currentAddress" defaultValue={initial.currentAddress ?? ""} /></label>
      <label className="block space-y-1 text-sm">Employer<Input name="employer" defaultValue={initial.employer ?? ""} /></label>
      <label className="block space-y-1 text-sm">Job title<Input name="jobTitle" defaultValue={initial.jobTitle ?? ""} /></label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="consentToContact" defaultChecked={initial.consentToContact} /> Consent to be contacted (events, surveys)
      </label>
      {msg && <p className="text-sm text-destructive sm:col-span-2">{msg}</p>}
      <div className="sm:col-span-2"><Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save alumni record"}</Button></div>
    </form>
  );
}
