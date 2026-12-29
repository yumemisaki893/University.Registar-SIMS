"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { dismissIncident, fileAppeal, fileCase, liftSanction, recordHearingNotes, resolveAppeal, resolveCase, scheduleHearing, startInvestigation } from "@/lib/conduct/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function IncidentActions({ incidentId, canManage }: { incidentId: string; canManage: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  async function run(fn: () => Promise<{ ok: boolean; error?: { message: string } }>) {
    const res = await fn();
    setMsg(res.ok ? "Done." : res.error?.message ?? "Failed.");
    if (res.ok) router.refresh();
  }
  if (!canManage) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Button size="sm" variant="outline" onClick={() => run(() => startInvestigation(incidentId))}>Start investigation</Button>
      <Button size="sm" onClick={() => run(() => fileCase(incidentId))}>File case</Button>
      <Button size="sm" variant="ghost" onClick={() => run(() => dismissIncident(incidentId, window.prompt("Dismissal reason (required, audited)") ?? ""))}>Dismiss</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function CaseActions({ caseId, canManage, canAppeal, canResolveAppeal }: { caseId: string; canManage: boolean; canAppeal: boolean; canResolveAppeal: boolean }) {
  const router = useRouter();
  const [hearingAt, setHearingAt] = useState("");
  const [notes, setNotes] = useState("");
  const [appealText, setAppealText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(label: string, fn: () => Promise<{ ok: boolean; error?: { message: string } }>) {
    setBusy(true);
    setMsg(null);
    const res = await fn();
    setBusy(false);
    setMsg(res.ok ? `${label} done.` : res.error?.message ?? "Failed.");
    if (res.ok) router.refresh();
  }

  return (
    <div className="space-y-2">
      {canManage && (
        <>
          <div className="flex flex-wrap items-end gap-2">
            <label className="block space-y-1 text-sm">Hearing date<Input type="datetime-local" value={hearingAt} onChange={(e) => setHearingAt(e.target.value)} /></label>
            <Button size="sm" disabled={busy || !hearingAt} onClick={() => run("Hearing scheduled", () => scheduleHearing(caseId, new Date(hearingAt).toISOString()))}>Schedule hearing</Button>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="block space-y-1 text-sm">Hearing notes<Input value={notes} onChange={(e) => setNotes(e.target.value)} className="w-64" /></label>
            <Button size="sm" variant="outline" disabled={busy || !notes.trim()} onClick={() => run("Notes recorded", () => recordHearingNotes(caseId, notes))}>Record notes</Button>
          </div>
          <ResolveCaseForm caseId={caseId} onDone={() => router.refresh()} />
          <LiftSanctionsHint caseId={caseId} onDone={() => router.refresh()} />
        </>
      )}
      {canAppeal && (
        <div className="flex flex-wrap items-end gap-2 border-t pt-2">
          <label className="block space-y-1 text-sm">Appeal grounds<Input value={appealText} onChange={(e) => setAppealText(e.target.value)} className="w-64" /></label>
          <Button size="sm" variant="secondary" disabled={busy || !appealText.trim()} onClick={() => run("Appeal filed", () => fileAppeal(caseId, appealText))}>File appeal</Button>
        </div>
      )}
      {canResolveAppeal && (
        <div className="flex flex-wrap items-end gap-2 border-t pt-2">
          <Button size="sm" disabled={busy} onClick={() => run("Appeal resolved", () => resolveAppeal(caseId, "UPHELD — original decision stands"))}>Uphold</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => run("Appeal resolved", () => resolveAppeal(caseId, "REVERSED — sanctions lifted"))}>Reverse</Button>
        </div>
      )}
      {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
    </div>
  );
}

function ResolveCaseForm({ caseId, onDone }: { caseId: string; onDone: () => void }) {
  const [summary, setSummary] = useState("");
  const [sanctionType, setSanctionType] = useState("WARNING");
  const [description, setDescription] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="rounded-md border p-3">
      <p className="mb-2 text-sm font-semibold">Resolve case</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="block space-y-1 text-sm">Resolution summary<Input value={summary} onChange={(e) => setSummary(e.target.value)} className="w-56" /></label>
        <label className="block space-y-1 text-sm">Sanction
          <select value={sanctionType} onChange={(e) => setSanctionType(e.target.value)} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            {["WARNING", "REPRIMAND", "COMMUNITY_SERVICE", "SUSPENSION", "EXPULSION", "EXCLUSION", "DISMISSAL", "RESTITUTION", "HOLD_ON_RECORDS"].map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label className="block space-y-1 text-sm">Sanction description<Input value={description} onChange={(e) => setDescription(e.target.value)} className="w-56" /></label>
        <Button
          size="sm"
          onClick={async () => {
            const res = await resolveCase(caseId, {
              resolutionSummary: summary,
              sanctions: description.trim() ? [{ sanctionType, description, blocks: [] }] : [],
            });
            setMsg(res.ok ? "Resolved." : res.error.message);
            if (res.ok) onDone();
          }}
        >
          Resolve case
        </Button>
      </div>
      {msg && <p className="mt-1 text-xs text-muted-foreground">{msg}</p>}
    </div>
  );
}

function LiftSanctionsHint({ caseId, onDone }: { caseId: string; onDone: () => void }) {
  const [sanctionId, setSanctionId] = useState("");
  const [reason, setReason] = useState("");
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="block space-y-1 text-sm">Sanction ID<Input value={sanctionId} onChange={(e) => setSanctionId(e.target.value)} className="w-44" /></label>
      <label className="block space-y-1 text-sm">Lift reason<Input value={reason} onChange={(e) => setReason(e.target.value)} className="w-48" /></label>
      <Button size="sm" variant="outline" onClick={async () => { const r = await liftSanction(sanctionId, reason); if (r.ok) onDone(); }}>
        Lift sanction
      </Button>
      <span className="sr-only">{caseId}</span>
    </div>
  );
}
