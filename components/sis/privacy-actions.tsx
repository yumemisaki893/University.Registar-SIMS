"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { exportStudentData } from "@/lib/privacy/export";
import { requestRectification } from "@/lib/privacy/rectify";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Download-my-data button (Admin/Registrar on detail; Student on own profile). */
export function ExportDataButton({ studentId, label = "Download data (JSON)" }: { studentId: string; label?: string }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onClick() {
    setError(null);
    setBusy(true);
    try {
      const bundle = await exportStudentData(studentId);
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `student-${studentId}-export.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <Button type="button" variant="outline" size="sm" onClick={onClick} disabled={busy}>
        {busy ? "Preparing…" : label}
      </Button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </span>
  );
}

/** Request-correction modal (simple inline dialog) backed by requestRectification. */
export function RequestCorrectionButton({ studentId }: { studentId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function onSubmit(formData: FormData) {
    setMsg(null);
    const changes: Record<string, unknown> = {};
    for (const [key, value] of formData.entries()) {
      const v = String(value).trim();
      if (v) changes[key] = key === "dateOfBirth" ? new Date(v).toISOString() : v;
    }
    try {
      const row = await requestRectification(studentId, changes);
      setMsg(`Request submitted (status: ${row.status}). Await admin/registrar review.`);
      setOpen(false);
      router.refresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Submission failed (empty/invalid changes?).");
    }
  }

  return (
    <span>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen((v) => !v)}>
        Request correction
      </Button>
      {msg && <span className="ml-2 text-xs text-muted-foreground">{msg}</span>}
      {open && (
        <form action={onSubmit} className="mt-3 grid max-w-lg gap-3 rounded-md border p-4 sm:grid-cols-2">
          <p className="text-sm font-semibold sm:col-span-2">Request a correction</p>
          <label className="block space-y-1 text-sm">First name<Input name="firstName" /></label>
          <label className="block space-y-1 text-sm">Last name<Input name="lastName" /></label>
          <label className="block space-y-1 text-sm">Email<Input name="email" type="email" /></label>
          <label className="block space-y-1 text-sm">Phone<Input name="phone" /></label>
          <label className="block space-y-1 text-sm">Date of birth<Input name="dateOfBirth" type="date" /></label>
          <label className="block space-y-1 text-sm">
            Gender
            <select name="gender" className="flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm" defaultValue="">
              <option value="">— keep —</option>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
              <option value="OTHER">Other</option>
            </select>
          </label>
          <label className="block space-y-1 text-sm sm:col-span-2">Address<Input name="address" /></label>
          <div className="sm:col-span-2">
            <Button type="submit" size="sm">Submit request</Button>
          </div>
        </form>
      )}
    </span>
  );
}
