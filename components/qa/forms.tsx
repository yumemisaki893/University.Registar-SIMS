"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  archiveEvidence, assignRequirement, createAccreditationBody, createAccreditationCycle,
  createAccreditationRequirement, createAccreditationStandard, generateSelfStudyPdf,
  linkSystemReport, recordVisitOutcome, saveSelfStudyNarrative, submitSelfStudy,
  updateRequirementStatus, uploadEvidence,
} from "@/lib/qa/accreditation";
import { assignProgramRole, endProgramAssignment } from "@/lib/qa/assignments";
import {
  closeProgramReview, planProgramReview, startProgramReview, uploadActionPlan, uploadReviewReport,
} from "@/lib/qa/program-review";
import {
  approveRevision, attachCMO, deferRevision, initiateRevision, recordConsultation,
  rejectRevision, startConsultation, submitRevisionForApproval,
} from "@/lib/qa/curriculum-revision";
import {
  advanceToAct, advanceToCheck, advanceToDo, attachEvidence, closeCICycle,
  createCICycle, suggestNextCICycle, updateAct, updateCheck, updateDo, updatePlan,
} from "@/lib/ci/actions";
import { linkEvidence, unlinkEvidence, uploadLibraryItem } from "@/lib/qa/evidence-library";
import { createSavedReport, runSavedReport, scheduleSavedReport } from "@/lib/research/saved-reports";
import { refreshWarehouseAction } from "@/lib/warehouse/refresh";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";
type Res = { ok: boolean; error?: { message: string } };

export function useQaRun() {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  async function run(label: string, fn: () => Promise<Res>) {
    const res = await fn();
    setMsg(res.ok ? `${label} done.` : res.error?.message ?? "Failed.");
    if (res.ok) { toast.success(label); router.refresh(); }
    else toast.error(res.error?.message ?? "Failed");
    return res;
  }
  return { msg, setMsg, run, router };
}

async function readFile(file: File) {
  return { name: file.name, type: file.type, size: file.size, bytes: Array.from(new Uint8Array(await file.arrayBuffer())) };
}

export function AssignRoleForm({ faculty }: { faculty: { id: string; name: string }[] }) {
  const { msg, run } = useQaRun();
  async function onSubmit(fd: FormData) {
    await run("Role assigned", () => assignProgramRole({
      facultyId: String(fd.get("facultyId")), program: String(fd.get("program")), role: String(fd.get("role")),
    }));
  }
  return (
    <form action={onSubmit} className="flex flex-wrap items-end gap-2 rounded-md border p-3">
      <label className="block space-y-1 text-sm">Faculty<select name="facultyId" required className={selectCls}>{faculty.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Program<Input name="program" required /></label>
      <label className="block space-y-1 text-sm">Role<select name="role" className={selectCls} defaultValue="PROGRAM_CHAIR">{["PROGRAM_CHAIR", "AREA_COORDINATOR", "OBE_COORDINATOR", "ACCREDITATION_LEAD"].map((r) => <option key={r}>{r}</option>)}</select></label>
      <Button type="submit" size="sm">Assign</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function EndAssignmentButton({ assignmentId }: { assignmentId: string }) {
  const { run } = useQaRun();
  return (
    <Button
      size="sm" variant="ghost"
      onClick={async () => {
        const reason = window.prompt("End reason (required)");
        if (!reason?.trim()) return;
        await run("Assignment ended", () => endProgramAssignment(assignmentId, reason));
      }}
    >
      End
    </Button>
  );
}

export function CreateCycleForm({ bodies, officers }: { bodies: { id: string; code: string; level: string }[]; officers: { id: string; name: string }[] }) {
  const { msg, run } = useQaRun();
  async function onSubmit(fd: FormData) {
    await run("Cycle created", () => createAccreditationCycle({
      bodyId: String(fd.get("bodyId")),
      program: String(fd.get("program") || "") || undefined,
      academicYear: String(fd.get("academicYear")),
      level: String(fd.get("level")),
      leadOfficerId: String(fd.get("leadOfficerId")),
      targetSubmissionAt: String(fd.get("targetSubmissionAt") || "") || undefined,
      visitAt: String(fd.get("visitAt") || "") || undefined,
      visitEndAt: String(fd.get("visitEndAt") || "") || undefined,
    }));
  }
  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-3">
      <p className="font-semibold sm:col-span-3">Create accreditation cycle</p>
      <label className="block space-y-1 text-sm">Body<select name="bodyId" required className={selectCls}>{bodies.map((b) => <option key={b.id} value={b.id}>{b.code} ({b.level})</option>)}</select></label>
      <label className="block space-y-1 text-sm">Program (blank = institutional)<Input name="program" /></label>
      <label className="block space-y-1 text-sm">Academic year<Input name="academicYear" required placeholder="2026-2027" /></label>
      <label className="block space-y-1 text-sm">Level<select name="level" className={selectCls} defaultValue="PROGRAM">{["INSTITUTIONAL", "PROGRAM", "CONSTITUENT", "AREA"].map((l) => <option key={l}>{l}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Lead officer<select name="leadOfficerId" required className={selectCls}>{officers.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Target submission<Input name="targetSubmissionAt" type="datetime-local" /></label>
      <label className="block space-y-1 text-sm">Visit start<Input name="visitAt" type="datetime-local" /></label>
      <label className="block space-y-1 text-sm">Visit end<Input name="visitEndAt" type="datetime-local" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create cycle</Button></div>
    </form>
  );
}

export function BodyStandardForms({ bodies }: { bodies: { id: string; code: string }[] }) {
  const { msg, run } = useQaRun();
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <form
        className="grid gap-2 rounded-md border p-3"
        action={async (fd: FormData) => {
          await run("Body created", () => createAccreditationBody({
            code: String(fd.get("code")), name: String(fd.get("name")),
            level: String(fd.get("level")), description: String(fd.get("description") || "") || undefined,
          }));
        }}
      >
        <p className="font-semibold">New accreditation body</p>
        <label className="block space-y-1 text-sm">Code<Input name="code" required /></label>
        <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
        <label className="block space-y-1 text-sm">Level<select name="level" className={selectCls} defaultValue="PROGRAM">{["INSTITUTIONAL", "PROGRAM", "CONSTITUENT", "AREA"].map((l) => <option key={l}>{l}</option>)}</select></label>
        <label className="block space-y-1 text-sm">Description<Input name="description" /></label>
        <Button type="submit" size="sm">Create body</Button>
      </form>
      <form
        className="grid gap-2 rounded-md border p-3"
        action={async (fd: FormData) => {
          await run("Standard created", () => createAccreditationStandard({
            bodyId: String(fd.get("bodyId")), code: String(fd.get("code")), name: String(fd.get("name")),
            parentId: String(fd.get("parentId") || "") || undefined,
            orderIndex: Number(fd.get("orderIndex") || 0),
          }));
        }}
      >
        <p className="font-semibold">New standard</p>
        <label className="block space-y-1 text-sm">Body<select name="bodyId" required className={selectCls}>{bodies.map((b) => <option key={b.id} value={b.id}>{b.code}</option>)}</select></label>
        <label className="block space-y-1 text-sm">Code<Input name="code" required placeholder="AREA-I" /></label>
        <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
        <label className="block space-y-1 text-sm">Parent standard ID (optional)<Input name="parentId" /></label>
        <label className="block space-y-1 text-sm">Order<Input name="orderIndex" type="number" defaultValue={0} /></label>
        <Button type="submit" size="sm">Create standard</Button>
      </form>
      <p className="text-sm text-muted-foreground">{msg ?? "Standards can also be seeded from prisma/seed/accreditation/ JSON via the seed script."}</p>
    </div>
  );
}

export function RequirementRow({ cycleRequirementId, assignees }: { cycleRequirementId: string; assignees: { id: string; name: string }[] }) {
  const { run, msg } = useQaRun();
  const [text, setText] = useState("");
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-1">
        <label className="block space-y-1 text-sm">Status
          <select id={`st-${cycleRequirementId}`} className={selectCls} defaultValue="NOT_STARTED">
            {["NOT_STARTED", "IN_PROGRESS", "EVIDENCE_COMPLETE", "READY_FOR_REVIEW", "REVIEWED", "DEFICIENT", "NOT_APPLICABLE"].map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <Button size="sm" variant="outline" onClick={() => {
          const el = document.getElementById(`st-${cycleRequirementId}`) as HTMLSelectElement | null;
          if (el) void run("Status updated", () => updateRequirementStatus(cycleRequirementId, el.value));
        }}>Set status</Button>
        <label className="block space-y-1 text-sm">Assignee
          <select id={`as-${cycleRequirementId}`} className={selectCls} defaultValue="">{assignees.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        </label>
        <Button size="sm" variant="outline" onClick={() => {
          const el = document.getElementById(`as-${cycleRequirementId}`) as HTMLSelectElement | null;
          if (el?.value) void run("Requirement assigned", () => assignRequirement(cycleRequirementId, el.value));
        }}>Assign</Button>
      </div>
      <div className="flex flex-wrap items-end gap-1">
        <label className="block flex-1 space-y-1 text-sm">Self-study narrative
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={20000} placeholder="Narrative response (saved with audit on change)…" className="w-full rounded-md border border-input bg-transparent px-2 py-1 text-sm" />
        </label>
        <Button size="sm" onClick={() => void run("Narrative saved", () => saveSelfStudyNarrative(cycleRequirementId, text))}>Save narrative</Button>
      </div>
      <EvidenceUploadForm cycleRequirementId={cycleRequirementId} />
      {msg && <p className="text-xs text-muted-foreground">{msg}</p>}
    </div>
  );
}

export function EvidenceUploadForm({ cycleRequirementId }: { cycleRequirementId: string }) {
  const { run, msg } = useQaRun();
  async function onSubmitReal(fd: FormData) {
    const file = fd.get("file") as File | null;
    if (!file) return;
    const payload = await readFile(file);
    await run("Evidence uploaded", () => uploadEvidence(cycleRequirementId, {
      title: String(fd.get("title")), description: String(fd.get("description") || "") || undefined, file: payload,
    }));
  }
  return (
    <form action={onSubmitReal} className="flex flex-wrap items-end gap-1">
      <label className="block space-y-1 text-sm">Evidence title<Input name="title" required className="w-44" /></label>
      <label className="block space-y-1 text-sm">File (≤50 MB)<input name="file" type="file" required accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,.pptx" className="block text-sm" /></label>
      <Button type="submit" size="sm" variant="outline">Upload evidence</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function LinkReportForm({ cycleRequirementId }: { cycleRequirementId: string }) {
  const { run, msg } = useQaRun();
  async function onSubmit(fd: FormData) {
    await run("System report linked", () => linkSystemReport(cycleRequirementId, {
      title: String(fd.get("title")),
      reportAction: String(fd.get("reportAction")),
      reportParams: String(fd.get("reportParams") || "") ? JSON.parse(String(fd.get("reportParams"))) : undefined,
    }));
  }
  return (
    <form action={onSubmit} className="mt-1 flex flex-wrap items-end gap-1">
      <label className="block space-y-1 text-sm">Title<Input name="title" required className="w-40" /></label>
      <label className="block space-y-1 text-sm">Report<select name="reportAction" className={selectCls}>
        <option value="graduation-summary">graduation-summary</option>
        <option value="enrollment-summary">enrollment-summary</option>
        <option value="obe-attainment">obe-attainment</option>
        <option value="finance-collections">finance-collections</option>
      </select></label>
      <label className="block space-y-1 text-sm">Params JSON<Input name="reportParams" placeholder='{"program":"BS CS"}' className="w-44" /></label>
      <Button type="submit" size="sm" variant="ghost">Link live report</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function ArchiveEvidenceButton({ evidenceId }: { evidenceId: string }) {
  const { run } = useQaRun();
  return (
    <Button
      size="sm" variant="ghost"
      onClick={async () => {
        const reason = window.prompt("Archive reason (required; evidence is never deleted)");
        if (!reason?.trim()) return;
        await run("Evidence archived", () => archiveEvidence(evidenceId, reason));
      }}
    >
      Archive
    </Button>
  );
}

export function SelfStudyActions({ cycleId }: { cycleId: string }) {
  const { run, msg } = useQaRun();
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Button size="sm" onClick={() => void run("Self-study PDF generated", () => generateSelfStudyPdf(cycleId))}>Generate PDF</Button>
      <Button size="sm" variant="secondary" onClick={() => void run("Self-study submitted", () => submitSelfStudy(cycleId))}>Submit self-study</Button>
      <Button
        size="sm" variant="outline"
        onClick={async () => {
          const reportBlobUrl = window.prompt("Outcome report URL (required)");
          if (!reportBlobUrl?.trim()) return;
          const status = window.prompt("Outcome: ACCREDITED / WITH_CONDITIONS / PROBATION / DENIED", "ACCREDITED") ?? "ACCREDITED";
          await run("Visit outcome recorded", () => recordVisitOutcome(cycleId, { status, reportBlobUrl }));
        }}
      >
        Record visit outcome
      </Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function ProgramReviewForm({ programs }: { programs: string[] }) {
  const { msg, run } = useQaRun();
  async function onSubmit(fd: FormData) {
    await run("Review planned", () => planProgramReview({
      program: String(fd.get("program")), reviewType: String(fd.get("reviewType")),
      academicYear: String(fd.get("academicYear")),
      leadReviewerId: String(fd.get("leadReviewerId") || "") || undefined,
    }));
  }
  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-4">
      <label className="block space-y-1 text-sm">Program<select name="program" required className={selectCls}>{programs.map((p) => <option key={p}>{p}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Type<select name="reviewType" className={selectCls} defaultValue="INTERNAL">{["INTERNAL", "PERIODIC", "EXTERNAL", "ACCREDITATION_VISIT", "CHED_EVALUATION"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Academic year<Input name="academicYear" required placeholder="2026-2027" /></label>
      <label className="block space-y-1 text-sm">Lead reviewer ID<Input name="leadReviewerId" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-4">{msg}</p>}
      <div className="sm:col-span-4"><Button type="submit" size="sm">Plan review</Button></div>
    </form>
  );
}

export function ProgramReviewActions({ reviewId }: { reviewId: string }) {
  const { run, msg, router } = useQaRun();
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Button size="sm" variant="outline" onClick={() => void run("Review started", () => startProgramReview(reviewId))}>Start</Button>
      <label className="text-sm">Report <input type="file" accept=".pdf,.jpg,.png" aria-label="Review report file" onChange={async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        const payload = await readFile(f);
        const summary = window.prompt("Report summary") ?? "";
        await run("Report uploaded", () => uploadReviewReport(reviewId, payload, { summary, recommendations: [] }));
      }} /></label>
      <label className="text-sm">Action plan <input type="file" accept=".pdf,.jpg,.png" aria-label="Action plan file" onChange={async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        const payload = await readFile(f);
        await run("Action plan uploaded", () => uploadActionPlan(reviewId, payload));
      }} /></label>
      <Button
        size="sm"
        onClick={async () => {
          const outcomeSummary = window.prompt("Outcome summary") ?? undefined;
          await run("Review closed", () => closeProgramReview(reviewId, { outcomeSummary }));
        }}
      >
        Close review
      </Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function RevisionForm({ programs, curricula }: { programs: string[]; curricula: { id: string; label: string }[] }) {
  const { msg, run } = useQaRun();
  async function onSubmit(fd: FormData) {
    await run("Revision initiated", () => initiateRevision({
      program: String(fd.get("program")), currentCurriculumId: String(fd.get("currentCurriculumId")),
      triggerReason: String(fd.get("triggerReason")),
      proposedVersion: String(fd.get("proposedVersion") || "") || undefined,
    }));
  }
  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-3">
      <p className="font-semibold sm:col-span-3">Initiate curriculum revision (draft clone auto-created)</p>
      <label className="block space-y-1 text-sm">Program<select name="program" required className={selectCls}>{programs.map((p) => <option key={p}>{p}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Current curriculum<select name="currentCurriculumId" required className={selectCls}>{curricula.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Proposed version<Input name="proposedVersion" placeholder="2027" /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Trigger reason<Input name="triggerReason" required placeholder="CMO update / accreditation recommendation" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Initiate revision</Button></div>
    </form>
  );
}

export function RevisionActions({ revisionId }: { revisionId: string }) {
  const { run, msg } = useQaRun();
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Button size="sm" variant="outline" onClick={() => void run("Consultation started", () => startConsultation(revisionId))}>Start consultation</Button>
      <Button
        size="sm" variant="outline"
        onClick={async () => {
          const group = window.prompt("Stakeholder group");
          if (!group) return;
          const summary = window.prompt("Consultation summary") ?? "";
          await run("Consultation recorded", () => recordConsultation(revisionId, { group, date: new Date().toISOString().slice(0, 10), summary }));
        }}
      >
        Record consultation
      </Button>
      <Button
        size="sm" variant="outline"
        onClick={async () => {
          const minutes = window.prompt("Minutes blob URL (required)");
          if (!minutes?.trim()) return;
          await run("Submitted for approval", () => submitRevisionForApproval(revisionId, { minutesBlobUrl: minutes }));
        }}
      >
        Submit for approval
      </Button>
      <Button
        size="sm"
        onClick={async () => {
          const eff = window.prompt("Effective from (YYYY-MM-DD)", "2027-08-16");
          const minutes = window.prompt("Minutes blob URL (required)");
          if (!eff || !minutes?.trim()) return;
          await run("Revision approved", () => approveRevision(revisionId, { effectiveFrom: new Date(eff).toISOString(), minutesBlobUrl: minutes }));
        }}
      >
        Approve
      </Button>
      <Button
        size="sm" variant="destructive"
        onClick={async () => {
          const reason = window.prompt("Rejection reason (required)");
          if (!reason?.trim()) return;
          await run("Revision rejected", () => rejectRevision(revisionId, reason));
        }}
      >
        Reject
      </Button>
      <Button
        size="sm" variant="ghost"
        onClick={async () => {
          const reason = window.prompt("Deferral reason (required)");
          if (!reason?.trim()) return;
          await run("Revision deferred", () => deferRevision(revisionId, reason));
        }}
      >
        Defer
      </Button>
      <Button
        size="sm" variant="ghost"
        onClick={async () => {
          const cmoNumber = window.prompt("CMO number");
          if (!cmoNumber) return;
          const cmoTitle = window.prompt("CMO title") ?? "";
          await run("CMO attached", () => attachCMO(revisionId, { cmoNumber, cmoTitle }));
        }}
      >
        Attach CMO
      </Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function CICycleForm({ programs, users }: { programs: string[]; users: { id: string; name: string }[] }) {
  const { msg, run } = useQaRun();
  async function onSubmit(fd: FormData) {
    await run("CI cycle created", () => createCICycle({
      program: String(fd.get("program")), academicYear: String(fd.get("academicYear")),
      ownerId: String(fd.get("ownerId")),
      linkedOutcomeCode: String(fd.get("linkedOutcomeCode") || "") || undefined,
      planJson: { goals: [{ goal: String(fd.get("goal") || "Improve outcomes"), metric: String(fd.get("metric") || "attainment ratio") }] },
    }));
  }
  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-3">
      <p className="font-semibold sm:col-span-3">Create CI cycle (PDCA)</p>
      <label className="block space-y-1 text-sm">Program<select name="program" required className={selectCls}>{programs.map((p) => <option key={p}>{p}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Academic year<Input name="academicYear" required /></label>
      <label className="block space-y-1 text-sm">Owner<select name="ownerId" required className={selectCls}>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Linked outcome code<Input name="linkedOutcomeCode" placeholder="PO1" /></label>
      <label className="block space-y-1 text-sm">Goal<Input name="goal" /></label>
      <label className="block space-y-1 text-sm">Metric<Input name="metric" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create cycle</Button></div>
    </form>
  );
}

export function CIActions({ cycleId, status }: { cycleId: string; status: string }) {
  const { run, msg, router } = useQaRun();
  const [jsonText, setJsonText] = useState("");
  async function submitStage() {
    let parsed: unknown;
    try { parsed = JSON.parse(jsonText || "{}"); } catch { toast.error("Invalid JSON"); return; }
    const fn = status === "PLAN" ? () => updatePlan(cycleId, parsed)
      : status === "DO" ? () => updateDo(cycleId, parsed)
      : status === "CHECK" ? () => updateCheck(cycleId, parsed)
      : () => updateAct(cycleId, parsed);
    await run("Stage saved", fn);
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1">
        {status === "PLAN" && <Button size="sm" onClick={() => void run("Advanced to DO", () => advanceToDo(cycleId))}>Advance to DO</Button>}
        {status === "DO" && <Button size="sm" onClick={() => void run("Advanced to CHECK", () => advanceToCheck(cycleId))}>Advance to CHECK</Button>}
        {status === "CHECK" && <Button size="sm" onClick={() => void run("Advanced to ACT", () => advanceToAct(cycleId))}>Advance to ACT</Button>}
        {status === "ACT" && <Button size="sm" onClick={() => void run("Cycle closed", () => closeCICycle(cycleId))}>Close cycle</Button>}
        <Button
          size="sm" variant="outline"
          onClick={async () => {
            const suggestion = await suggestNextCICycle(cycleId);
            const res = await createCICycle(suggestion);
            if (res.ok) { toast.success("Next cycle created from suggestion"); router.refresh(); }
            else toast.error(res.error.message);
          }}
        >
          Suggest & create next cycle
        </Button>
        <label className="text-sm">Evidence <input type="file" accept=".pdf,.jpg,.png" aria-label="CI evidence file" onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const payload = await readFile(f);
          await run("Evidence attached", () => attachEvidence(cycleId, payload));
        }} /></label>
      </div>
      {status !== "CLOSED" && (
        <div className="flex flex-wrap items-end gap-1">
          <label className="block flex-1 space-y-1 text-sm">Stage JSON ({status})
            <textarea value={jsonText} onChange={(e) => setJsonText(e.target.value)} rows={2} className="w-full rounded-md border border-input bg-transparent px-2 py-1 font-mono text-xs" placeholder='{"implementedActions":["..."],"startDate":"2026-08-16","endDate":"2026-12-15"}' />
          </label>
          <Button size="sm" variant="outline" onClick={() => void submitStage()}>Save stage</Button>
        </div>
      )}
      {msg && <p className="text-xs text-muted-foreground">{msg}</p>}
    </div>
  );
}

export function EvidenceLibraryUpload() {
  const { run, msg } = useQaRun();
  async function onSubmit(fd: FormData) {
    const file = fd.get("file") as File | null;
    if (!file) return;
    const tags = String(fd.get("tags") || "").split(",").map((t) => t.trim()).filter(Boolean);
    const payload = await readFile(file);
    await run("Library item uploaded", () => uploadLibraryItem({
      title: String(fd.get("title")), category: String(fd.get("category")), tags,
      description: String(fd.get("description") || "") || undefined,
    }, payload));
  }
  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-3">
      <p className="font-semibold sm:col-span-3">Upload to evidence library</p>
      <label className="block space-y-1 text-sm">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Category<select name="category" className={selectCls} defaultValue="REPORT">{["POLICY", "REPORT", "MINUTES", "CERTIFICATE", "PHOTO", "DATA"].map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Tags (comma list)<Input name="tags" /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">File<input name="file" type="file" required accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx" className="block text-sm" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Upload</Button></div>
    </form>
  );
}

export function LinkEvidenceForm({ libraryItemId, targets }: { libraryItemId: string; targets: { type: string; id: string; label: string }[] }) {
  const { run } = useQaRun();
  return (
    <span className="inline-flex items-center gap-1">
      <select id={`link-${libraryItemId}`} className={selectCls} aria-label="Link target">
        {targets.map((t) => <option key={`${t.type}-${t.id}`} value={`${t.type}:${t.id}`}>{t.label}</option>)}
      </select>
      <Button
        size="sm" variant="outline"
        onClick={() => {
          const el = document.getElementById(`link-${libraryItemId}`) as HTMLSelectElement | null;
          if (!el) return;
          const [type, ...rest] = el.value.split(":");
          void run("Evidence linked", () => linkEvidence(libraryItemId, type!, rest.join(":")));
        }}
      >
        Link
      </Button>
    </span>
  );
}

export function UnlinkButton({ linkId }: { linkId: string }) {
  const { run } = useQaRun();
  return (
    <Button
      size="sm" variant="ghost"
      onClick={async () => {
        const reason = window.prompt("Unlink reason (required)");
        if (!reason?.trim()) return;
        await run("Evidence unlinked", () => unlinkEvidence(linkId, reason));
      }}
    >
      Unlink
    </Button>
  );
}

export function RefreshWarehouseButton({ viewName }: { viewName?: string }) {
  const { run, msg } = useQaRun();
  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" variant="outline" onClick={() => void run("Warehouse refreshed", () => refreshWarehouseAction(viewName))}>Refresh warehouse</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function SavedReportForm({ views }: { views: readonly string[] }) {
  const { run, msg } = useQaRun();
  async function onSubmit(fd: FormData) {
    let queryJson: unknown;
    try { queryJson = JSON.parse(String(fd.get("queryJson") || "{}")); } catch { toast.error("Invalid query JSON"); return; }
    await run("Report saved", () => createSavedReport({
      name: String(fd.get("name")), viewName: String(fd.get("viewName")), queryJson,
    }));
  }
  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
      <p className="font-semibold sm:col-span-2">New saved report (allowlisted views/columns only)</p>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">View<select name="viewName" className={selectCls}>{views.map((v) => <option key={v}>{v}</option>)}</select></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Query JSON<textarea name="queryJson" rows={3} className="w-full rounded-md border border-input bg-transparent px-2 py-1 font-mono text-xs" defaultValue='{"groupBy":["program"],"metrics":[{"column":"applications","agg":"sum"}]}' /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-2">{msg}</p>}
      <div className="sm:col-span-2"><Button type="submit" size="sm">Save report</Button></div>
    </form>
  );
}

export function SavedReportActions({ reportId }: { reportId: string }) {
  const { run, msg } = useQaRun();
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Button size="sm" variant="outline" onClick={() => void run("Report run", () => runSavedReport(reportId))}>Run</Button>
      <Button
        size="sm" variant="ghost"
        onClick={async () => {
          const recipients = window.prompt("Recipient emails (comma list)");
          if (!recipients) return;
          const list = recipients.split(",").map((e) => e.trim()).filter(Boolean);
          await run("Schedule saved", () => scheduleSavedReport(reportId, { cadence: "WEEKLY", recipients: list, dayOfWeek: 1 }));
        }}
      >
        Schedule weekly
      </Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
