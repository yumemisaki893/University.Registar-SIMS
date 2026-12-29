"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { approveRectification, rejectRectification } from "@/lib/privacy/review";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function RectificationActions({ id, canReview }: { id: string; canReview: boolean }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!canReview) return <span className="text-xs text-muted-foreground">Admin review only</span>;

  async function act(kind: "approve" | "reject") {
    setBusy(true);
    setMsg(null);
    const res = kind === "approve" ? await approveRectification(id) : await rejectRectification(id, reason);
    setBusy(false);
    setMsg(res.ok ? "Done." : res.error.message);
    if (res.ok) router.refresh();
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Button size="sm" disabled={busy} onClick={() => act("approve")}>Approve & apply</Button>
      <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Rejection reason" className="w-44" aria-label="Rejection reason" />
      <Button size="sm" variant="outline" disabled={busy} onClick={() => act("reject")}>Reject</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
