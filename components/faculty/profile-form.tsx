"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { updateFacultyProfile } from "@/lib/faculty/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export function FacultyProfileForm({ initial }: { initial: { phone: string | null; address: string | null; specialization: string | null; photoUrl: string | null } }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(formData: FormData) {
    setBusy(true);
    setMsg(null);
    const res = await updateFacultyProfile({
      phone: String(formData.get("phone") || "") || undefined,
      address: String(formData.get("address") || "") || undefined,
      specialization: String(formData.get("specialization") || "") || undefined,
      photoUrl: String(formData.get("photoUrl") || "") || undefined,
    });
    setBusy(false);
    if (!res.ok) return setMsg(res.error.message);
    toast.success("Profile saved");
    router.refresh();
  }

  return (
    <form action={onSubmit} className="grid max-w-xl gap-3 rounded-md border p-4 sm:grid-cols-2">
      <label className="block space-y-1 text-sm">Phone<Input name="phone" defaultValue={initial.phone ?? ""} /></label>
      <label className="block space-y-1 text-sm">Specialization<Input name="specialization" defaultValue={initial.specialization ?? ""} /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Address<Input name="address" defaultValue={initial.address ?? ""} /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Photo URL<Input name="photoUrl" defaultValue={initial.photoUrl ?? ""} placeholder="https://…" /></label>
      {msg && <p className="text-sm text-destructive sm:col-span-2">{msg}</p>}
      <div className="sm:col-span-2"><Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save profile"}</Button></div>
    </form>
  );
}
