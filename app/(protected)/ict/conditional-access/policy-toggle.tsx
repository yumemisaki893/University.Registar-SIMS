"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { setPolicyActive } from "@/lib/security/policy-actions";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export function PolicyToggleButton({ id, isActive }: { id: string; isActive: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" variant="outline" onClick={async () => {
        const res = await setPolicyActive(id, !isActive);
        setMsg(res.ok ? (isActive ? "Policy deactivated." : "Policy activated.") : res.error.message);
        if (res.ok) { toast.success("Policy updated"); router.refresh(); }
      }}>{isActive ? "Deactivate" : "Activate"}</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
