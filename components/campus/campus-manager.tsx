"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createCampus, switchCampus } from "@/lib/campus/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export type CampusRow = { id: string; code: string; name: string; region: string; isMain: boolean; isActive: boolean };

export function CampusManager({ campuses }: { campuses: CampusRow[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onCreate(formData: FormData) {
    setBusy(true);
    setMsg(null);
    const res = await createCampus({
      code: String(formData.get("code")),
      name: String(formData.get("name")),
      region: String(formData.get("region")),
      city: String(formData.get("city") || "") || undefined,
      province: String(formData.get("province") || "") || undefined,
      contactEmail: String(formData.get("contactEmail") || "") || undefined,
      isMain: formData.get("isMain") === "on",
    });
    setBusy(false);
    if (!res.ok) return setMsg(res.error.message);
    toast.success("Campus created");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <form action={onCreate} className="grid gap-2 rounded-md border p-3 sm:grid-cols-3">
        <p className="font-semibold sm:col-span-3">Create campus</p>
        <label className="block space-y-1 text-sm">Code<Input name="code" required placeholder="NORTH" /></label>
        <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
        <label className="block space-y-1 text-sm">Region<Input name="region" required placeholder="NCR" /></label>
        <label className="block space-y-1 text-sm">City<Input name="city" /></label>
        <label className="block space-y-1 text-sm">Province<Input name="province" /></label>
        <label className="block space-y-1 text-sm">Contact email<Input name="contactEmail" type="email" /></label>
        <label className="inline-flex items-center gap-1 text-sm sm:col-span-3">
          <input type="checkbox" name="isMain" /> Designate as main campus
        </label>
        {msg && <p className="text-sm text-destructive sm:col-span-3">{msg}</p>}
        <div className="sm:col-span-3"><Button type="submit" size="sm" disabled={busy}>{busy ? "Creating…" : "Create campus"}</Button></div>
      </form>

      <div className="space-y-2">
        {campuses.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-mono font-medium">{c.code}</span>
            <span>{c.name} · {c.region}{c.isMain ? " · MAIN" : ""}{c.isActive ? "" : " · inactive"}</span>
            <Button
              size="sm" variant="outline" className="ml-auto"
              onClick={async () => { const r = await switchCampus(c.id); if (r.ok) { toast.success(`Now viewing ${c.code}`); router.refresh(); } else toast.error(r.error.message); }}
            >
              Switch here
            </Button>
          </div>
        ))}
        {campuses.length === 0 && <p className="text-sm text-muted-foreground">No campuses.</p>}
      </div>
    </div>
  );
}
