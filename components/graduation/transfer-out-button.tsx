"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { withdrawStudentForTransfer } from "@/lib/graduation/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

/** Admin: withdraw a student for transfer-out, then jump to document issuance (Honorable Dismissal). */
export function TransferOutButton({ studentId }: { studentId: string }) {
  const router = useRouter();
  const [destination, setDestination] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Input value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Destination institution" className="w-44" aria-label="Destination institution" />
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          const res = await withdrawStudentForTransfer(studentId, destination);
          setBusy(false);
          if (!res.ok) return setMsg(res.error.message);
          toast.success("Student withdrawn for transfer — issue the Honorable Dismissal next");
          router.push("/admin/documents/issue");
          router.refresh();
        }}
      >
        Withdraw for transfer
      </Button>
      {msg && <span className="text-xs text-destructive">{msg}</span>}
    </span>
  );
}
