"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { fulfillDsar, submitDsar } from "@/lib/privacy/dsar";
import { Button } from "@/components/ui/button";

export function SubmitDsarForm({ studentId, canSubmit }: { studentId: string; canSubmit: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!canSubmit) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {(["EXPORT", "CORRECTION", "ERASURE"] as const).map((type) => (
        <Button
          key={type}
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setMsg(null);
            const res = await submitDsar(studentId, type);
            setBusy(false);
            setMsg(res.ok ? `${type} request submitted.` : res.error.message);
            if (res.ok) router.refresh();
          }}
        >
          Request {type.toLowerCase()}
        </Button>
      ))}
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </div>
  );
}

export function FulfillDsarButton({ id }: { id: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <span className="inline-flex items-center gap-1">
      <Button
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          const res = await fulfillDsar(id);
          setBusy(false);
          setMsg(res.ok ? "Fulfilled." : res.error.message);
          if (res.ok) router.refresh();
        }}
      >
        Fulfill
      </Button>
      {msg && <span className="text-xs text-destructive">{msg}</span>}
    </span>
  );
}
