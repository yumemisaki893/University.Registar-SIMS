"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { approveGradeSubmission, lockTermGrades, overrideGrade, rejectGradeSubmission, unlockTermGrades } from "@/lib/faculty/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function GradeReviewActions({ submissionId, canReview }: { submissionId: string; canReview: boolean }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(kind: "approve" | "reject") {
    setBusy(true);
    setMsg(null);
    const res = kind === "approve" ? await approveGradeSubmission(submissionId) : await rejectGradeSubmission(submissionId, reason);
    setBusy(false);
    setMsg(res.ok ? "Done." : res.error.message);
    if (res.ok) router.refresh();
  }

  if (!canReview) return <span className="text-xs text-muted-foreground">Awaiting Registrar review</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Button size="sm" disabled={busy} onClick={() => act("approve")}>Approve</Button>
      <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Rejection reason" className="w-44" aria-label="Rejection reason" />
      <Button size="sm" variant="outline" disabled={busy} onClick={() => act("reject")}>Reject</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function OverrideGradeForm({ enrollmentId }: { enrollmentId: string }) {
  const router = useRouter();
  const [grade, setGrade] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Input value={grade} onChange={(e) => setGrade(e.target.value)} placeholder="1.50" className="w-20" aria-label="Override grade" />
      <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Override reason (required)" className="w-44" aria-label="Override reason" />
      <Button
        size="sm"
        variant="outline"
        onClick={async () => {
          const res = await overrideGrade(enrollmentId, grade.trim(), reason.trim());
          setMsg(res.ok ? "Overridden (submission reopened)." : res.error.message);
          if (res.ok) router.refresh();
        }}
      >
        Override
      </Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function TermGradeLockControls({ termId, gradesLocked }: { termId: string; gradesLocked: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      {gradesLocked ? (
        <Button size="sm" variant="outline" onClick={async () => { const r = await unlockTermGrades(termId); setMsg(r.ok ? "Term unlocked." : r.error.message); if (r.ok) router.refresh(); }}>Unlock term grades</Button>
      ) : (
        <Button size="sm" variant="outline" onClick={async () => { const r = await lockTermGrades(termId); setMsg(r.ok ? "Term grades locked." : r.error.message); if (r.ok) router.refresh(); }}>Lock term grades</Button>
      )}
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
