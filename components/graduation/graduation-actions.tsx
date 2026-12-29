"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  approveByBoard, approveByRegistrar, blockClearanceItem, endorseByCommittee,
  graduate, rejectApplication, signOffClearanceItem, withdrawApplication,
} from "@/lib/graduation/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import type { ClearanceDepartment } from "@/generated/prisma/client";

export function ClearanceRowActions({ applicationId, department, canAct }: { applicationId: string; department: ClearanceDepartment; canAct: boolean }) {
  const router = useRouter();
  const [remarks, setRemarks] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!canAct) return <span className="text-xs text-muted-foreground">Not your department</span>;

  async function act(kind: "clear" | "block") {
    setBusy(true);
    setMsg(null);
    const res = kind === "clear"
      ? await signOffClearanceItem(applicationId, department, remarks || undefined)
      : await blockClearanceItem(applicationId, department, remarks);
    setBusy(false);
    setMsg(res.ok ? "Done." : res.error.message);
    if (res.ok) { toast.success(kind === "clear" ? "Cleared" : "Blocked"); router.refresh(); }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Remarks (required to block)" className="w-44" aria-label="Clearance remarks" />
      <Button size="sm" disabled={busy} onClick={() => act("clear")}>Clear</Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => act("block")}>Block</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function GraduationWorkflowActions({ applicationId, status }: { applicationId: string; status: string }) {
  const router = useRouter();
  const [resolution, setResolution] = useState("");
  const [honors, setHonors] = useState("");
  const [degreeTitle, setDegreeTitle] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(label: string, fn: () => Promise<{ ok: boolean; error?: { message: string } }>) {
    if (!window.confirm(`${label}?`)) return;
    setBusy(true);
    setMsg(null);
    const res = await fn();
    setBusy(false);
    setMsg(res.ok ? "Done." : res.error?.message ?? "Failed.");
    if (res.ok) { toast.success(label); router.refresh(); }
  }

  return (
    <div className="space-y-3 rounded-md border p-3">
      <p className="text-sm font-semibold">Workflow actions <span className="font-normal text-muted-foreground">(linear: endorse → registrar → board → graduate)</span></p>
      {msg && <p className="text-sm text-destructive">{msg}</p>}
      {status === "CLEARANCE_COMPLETE" && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="block space-y-1 text-sm">Honors override<Input value={honors} onChange={(e) => setHonors(e.target.value)} placeholder="blank = computed" /></label>
          <label className="block space-y-1 text-sm">Degree title<Input value={degreeTitle} onChange={(e) => setDegreeTitle(e.target.value)} placeholder="Bachelor of Science in …" /></label>
          <Button disabled={busy} onClick={() => run("Endorse by committee", () => endorseByCommittee(applicationId, { honors: honors || undefined, degreeTitle: degreeTitle || undefined }))}>Endorse by committee</Button>
        </div>
      )}
      {status === "COMMITTEE_ENDORSED" && (
        <Button disabled={busy} onClick={() => run("Approve by Registrar", () => approveByRegistrar(applicationId))}>Approve by Registrar</Button>
      )}
      {status === "REGISTRAR_APPROVED" && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="block space-y-1 text-sm">Board resolution no.<Input value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="Res. 2026-001" /></label>
          <Button disabled={busy || !resolution.trim()} onClick={() => run("Approve by Board", () => approveByBoard(applicationId, resolution))}>Approve by Board</Button>
        </div>
      )}
      {status === "BOARD_APPROVED" && (
        <Button disabled={busy} onClick={() => run("Graduate student", () => graduate(applicationId))}>Graduate</Button>
      )}
      {(status === "APPLIED" || status === "CLEARANCE_PENDING" || status === "CLEARANCE_COMPLETE") && (
        <div className="flex flex-wrap items-end gap-2 border-t pt-3">
          <label className="block space-y-1 text-sm">Reason<Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Required" /></label>
          <Button variant="outline" disabled={busy} onClick={() => run("Withdraw application", () => withdrawApplication(applicationId, reason))}>Withdraw</Button>
          <Button variant="destructive" disabled={busy} onClick={() => run("Reject application", () => rejectApplication(applicationId, reason))}>Reject</Button>
        </div>
      )}
      {status === "GRADUATED" && (
        <p className="text-sm text-muted-foreground">
          Graduated — diploma issuance: <a className="underline" href="/admin/documents/issue">Issue document</a> (kind DIPLOMA). No undo exists by design.
        </p>
      )}
    </div>
  );
}
