"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { switchCampus } from "@/lib/campus/actions";
import { toast } from "sonner";

export function CampusSwitcher({ campuses, activeCampusId }: { campuses: { id: string; code: string; name: string }[]; activeCampusId: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (campuses.length <= 1) return null;
  return (
    <label className="inline-flex items-center gap-1 text-sm">
      <span className="sr-only">Campus</span>
      <select
        aria-label="Active campus"
        className="h-10 rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        value={activeCampusId ?? campuses[0]!.id}
        disabled={busy}
        onChange={async (e) => {
          setBusy(true);
          const res = await switchCampus(e.target.value);
          setBusy(false);
          if (res.ok) { toast.success("Campus switched"); router.refresh(); }
          else toast.error(res.error.message);
        }}
      >
        {campuses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
      </select>
    </label>
  );
}
