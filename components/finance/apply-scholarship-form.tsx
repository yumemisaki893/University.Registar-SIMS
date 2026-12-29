"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { applyScholarship } from "@/lib/finance/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ApplyScholarshipForm({ scholarships, students, terms }: { scholarships: { id: string; code: string; name: string }[]; students: { id: string; label: string }[]; terms: { id: string; code: string }[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";

  async function onSubmit(formData: FormData) {
    const docs = String(formData.get("documents") || "").split(",").map((s) => s.trim()).filter(Boolean);
    const res = await applyScholarship(
      String(formData.get("studentId")),
      String(formData.get("scholarshipId")),
      String(formData.get("academicYear")),
      String(formData.get("termId") || "") || undefined,
      docs.map((d) => ({ name: d, status: "PENDING" })),
    );
    setMsg(res.ok ? "Grant application created." : res.error.message);
    if (res.ok) router.refresh();
  }

  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-3">
      <p className="font-semibold sm:col-span-3">Apply scholarship (Finance/Registrar)</p>
      <label className="block space-y-1 text-sm">Student<select name="studentId" required className={selectCls} defaultValue="">{students.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Scholarship<select name="scholarshipId" required className={selectCls} defaultValue="">{scholarships.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Term (optional)<select name="termId" className={selectCls} defaultValue=""><option value="">All terms</option>{terms.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Academic year<Input name="academicYear" required placeholder="2026-2027" /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Required documents (comma list)<Input name="documents" placeholder="TOR, Report Card, Certificate of Indigency" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create grant application</Button></div>
    </form>
  );
}
