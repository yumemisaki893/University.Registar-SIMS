"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { applyDiscount } from "@/lib/finance/actions";
import { Button } from "@/components/ui/button";

export function ApplySelfDiscount({ studentId, discounts }: { studentId: string; discounts: { id: string; code: string; name: string; value: string; type: string }[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="mt-2 space-y-2">
      <ul className="space-y-1 text-sm">
        {discounts.map((d) => (
          <li key={d.id} className="flex items-center gap-2">
            <span className="font-medium">{d.code}</span>
            <span className="text-muted-foreground">{d.name} · {d.type === "PERCENTAGE" ? `${d.value}%` : d.value}</span>
            <Button
              size="sm"
              variant="outline"
              className="ml-auto"
              onClick={async () => {
                const res = await applyDiscount(studentId, d.id, undefined);
                setMsg(res.ok ? `${d.code} applied.` : res.error.message);
                if (res.ok) router.refresh();
              }}
            >
              Apply
            </Button>
          </li>
        ))}
      </ul>
      {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
    </div>
  );
}
