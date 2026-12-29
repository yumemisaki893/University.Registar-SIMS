"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { archiveApplicationCycle, cloneApplicationCycle, createApplicationCycle, createProgramSlot, recordApplicationFee, rejectApplicationDocument, updateProgramSlot, verifyApplicationDocument, verifyEducation, preCreateTransferCredit, preApproveScholarshipGrant, checkShifteeStanding } from "@/lib/admissions/actions-officer";
import { createExam, recordExamAttendance, releaseExamScores } from "@/lib/admissions/exams";
import { cancelInterview, recordInterviewResult, rescheduleInterview, scheduleInterview } from "@/lib/admissions/interviews";
import { recordDecision } from "@/lib/admissions/decisions";
import { generateOffer, revokeOffer } from "@/lib/admissions/offers";
import { removeFromWaitlist } from "@/lib/admissions/waitlist";
import { convertApplicantToStudent, reverseConversion } from "@/lib/admissions/conversion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";

type Res = { ok: boolean; error?: { message: string } };

function useRun() {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  async function run(label: string, fn: () => Promise<Res>) {
    const res = await fn();
    setMsg(res.ok ? `${label} done.` : res.error?.message ?? "Failed.");
    if (res.ok) { toast.success(label); router.refresh(); }
    else toast.error(res.error?.message ?? "Failed");
  }
  return { msg, setMsg, run, router };
}

export function CycleForm({ terms }: { terms: { id: string; code: string }[] }) {
  const { msg, run } = useRun();
  async function onSubmit(formData: FormData) {
    await run("Cycle created", () => createApplicationCycle({
      code: String(formData.get("code")),
      label: String(formData.get("label")),
      academicYear: String(formData.get("academicYear")),
      semester: String(formData.get("semester")),
      termId: String(formData.get("termId") || "") || undefined,
      opensAt: new Date(String(formData.get("opensAt"))).toISOString(),
      closesAt: new Date(String(formData.get("closesAt"))).toISOString(),
      decisionBy: new Date(String(formData.get("decisionBy"))).toISOString(),
      acceptanceBy: new Date(String(formData.get("acceptanceBy"))).toISOString(),
      enrollmentStart: new Date(String(formData.get("enrollmentStart"))).toISOString(),
      enrollmentEnd: new Date(String(formData.get("enrollmentEnd"))).toISOString(),
      applicationFeeWaived: formData.get("feeWaived") === "on",
      applicationFeeAmount: String(formData.get("feeAmount") || "") || undefined,
    }));
  }
  const dateFields = ["opensAt", "closesAt", "decisionBy", "acceptanceBy", "enrollmentStart", "enrollmentEnd"] as const;
  const labels: Record<string, string> = { opensAt: "Opens", closesAt: "Closes", decisionBy: "Decision by", acceptanceBy: "Acceptance by", enrollmentStart: "Enrollment start", enrollmentEnd: "Enrollment end" };
  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-3">
      <p className="font-semibold sm:col-span-3">Create cycle</p>
      <label className="block space-y-1 text-sm">Code<Input name="code" required placeholder="AY2027-2028-SEM1" /></label>
      <label className="block space-y-1 text-sm">Label<Input name="label" required /></label>
      <label className="block space-y-1 text-sm">Academic year<Input name="academicYear" required placeholder="2027-2028" /></label>
      <label className="block space-y-1 text-sm">Semester<select name="semester" className={selectCls} defaultValue="FIRST"><option>FIRST</option><option>SECOND</option><option>SUMMER</option></select></label>
      <label className="block space-y-1 text-sm">Linked term<select name="termId" className={selectCls} defaultValue=""><option value="">— none —</option>{terms.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Fee amount (PHP)<Input name="feeAmount" type="number" step="0.01" /></label>
      {dateFields.map((f) => (
        <label key={f} className="block space-y-1 text-sm">{labels[f]}<Input name={f} type="datetime-local" required /></label>
      ))}
      <label className="inline-flex items-center gap-1 text-sm"><input type="checkbox" name="feeWaived" /> Waive application fee</label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create cycle</Button></div>
    </form>
  );
}

export function CycleActions({ cycle }: { cycle: { id: string; code: string } }) {
  const { run } = useRun();
  return (
    <span className="inline-flex gap-1">
      <Button
        size="sm" variant="outline"
        onClick={async () => {
          const code = window.prompt("New cycle code", `${cycle.code}-COPY`);
          if (!code) return;
          const nd = (d: Date) => new Date(d.getTime() + 365 * 86400000).toISOString();
          const src = await (async () => {
            const res = await fetch(location.href).then(() => null).catch(() => null);
            void res;
            return null;
          })();
          void src;
          await run("Cycle cloned", () => cloneApplicationCycle(cycle.id, {
            code,
            label: `${code} Admissions`,
            academicYear: code.match(/\d{4}/)?.[0] ? `${code.match(/\d{4}/)?.[0]}-${Number(code.match(/\d{4}/)?.[0]) + 1}` : "2027-2028",
            semester: "FIRST",
            opensAt: nd(new Date()), closesAt: nd(new Date(Date.now() + 90 * 86400000)),
            decisionBy: nd(new Date(Date.now() + 120 * 86400000)), acceptanceBy: nd(new Date(Date.now() + 150 * 86400000)),
            enrollmentStart: nd(new Date(Date.now() + 151 * 86400000)), enrollmentEnd: nd(new Date(Date.now() + 200 * 86400000)),
            applicationFeeWaived: true,
          }));
        }}
      >
        Clone
      </Button>
      <Button size="sm" variant="ghost" onClick={() => run("Cycle archived", () => archiveApplicationCycle(cycle.id))}>Archive</Button>
    </span>
  );
}

export function SlotForm({ cycles }: { cycles: { id: string; code: string }[] }) {
  const { msg, run } = useRun();
  async function onSubmit(formData: FormData) {
    await run("Slot created", () => createProgramSlot({
      cycleId: String(formData.get("cycleId")),
      program: String(formData.get("program")),
      yearLevel: Number(formData.get("yearLevel") || 1),
      quota: Number(formData.get("quota")),
      waitlistMax: Number(formData.get("waitlistMax") || 50),
      reservedSlotsJson: { scholar: Number(formData.get("reservedScholar") || 0), transfer: Number(formData.get("reservedTransfer") || 0) },
    }));
  }
  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-3">
      <p className="font-semibold sm:col-span-3">Create program slot</p>
      <label className="block space-y-1 text-sm">Cycle<select name="cycleId" required className={selectCls} defaultValue="">{cycles.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Program<Input name="program" required /></label>
      <label className="block space-y-1 text-sm">Year level<Input name="yearLevel" type="number" min={1} max={6} defaultValue={1} /></label>
      <label className="block space-y-1 text-sm">Quota<Input name="quota" type="number" min={1} required /></label>
      <label className="block space-y-1 text-sm">Waitlist max<Input name="waitlistMax" type="number" min={0} defaultValue={50} /></label>
      <label className="block space-y-1 text-sm">Reserved: scholar<Input name="reservedScholar" type="number" min={0} defaultValue={0} /></label>
      <label className="block space-y-1 text-sm">Reserved: transfer<Input name="reservedTransfer" type="number" min={0} defaultValue={0} /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create slot</Button></div>
    </form>
  );
}

export function SlotQuotaEditor({ slotId }: { slotId: string }) {
  const { run } = useRun();
  const [quota, setQuota] = useState("");
  return (
    <span className="inline-flex items-center gap-1">
      <Input value={quota} onChange={(e) => setQuota(e.target.value)} placeholder="New quota" className="w-24" aria-label="New quota" />
      <Button size="sm" variant="outline" onClick={() => run("Quota updated", () => updateProgramSlot(slotId, { quota: Number(quota) }))}>Set quota</Button>
    </span>
  );
}

export function DocumentVerifyActions({ documentId }: { documentId: string }) {
  const { run } = useRun();
  return (
    <span className="inline-flex gap-1">
      <Button size="sm" onClick={() => run("Document verified", () => verifyApplicationDocument(documentId))}>Verify</Button>
      <Button
        size="sm" variant="destructive"
        onClick={async () => {
          const reason = window.prompt("Rejection reason (required, shown to applicant)");
          if (!reason?.trim()) return;
          await run("Document rejected", () => rejectApplicationDocument(documentId, reason));
        }}
      >
        Reject
      </Button>
    </span>
  );
}

export function EducationVerifyButton({ educationId, verified }: { educationId: string; verified: boolean }) {
  const { run } = useRun();
  return (
    <Button size="sm" variant="outline" onClick={() => run(verified ? "Education unverified" : "Education verified", () => verifyEducation(educationId, !verified))}>
      {verified ? "Unverify" : "Mark verified"}
    </Button>
  );
}

export function RecordFeeForm({ applicationId }: { applicationId: string }) {
  const { msg, setMsg, router } = useRun();
  async function onSubmit(formData: FormData) {
    const res = await recordApplicationFee(applicationId, {
      amount: Number(formData.get("amount")),
      referenceNumber: String(formData.get("referenceNumber")),
      method: String(formData.get("method")),
    });
    setMsg(res.ok ? "Fee recorded." : res.error.message);
    if (res.ok) router.refresh();
  }
  return (
    <form action={onSubmit} className="flex flex-wrap items-end gap-2">
      <label className="block space-y-1 text-sm">Amount<Input name="amount" type="number" step="0.01" required className="w-32" /></label>
      <label className="block space-y-1 text-sm">Reference<Input name="referenceNumber" required className="w-44" /></label>
      <label className="block space-y-1 text-sm">Type<select name="method" className={selectCls}><option value="APPLICATION_FEE">APPLICATION_FEE</option><option value="RESERVATION_FEE">RESERVATION_FEE</option></select></label>
      <Button type="submit" size="sm">Record payment</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function PreCreateForms({ applicationId, scholarships }: { applicationId: string; scholarships: { id: string; code: string }[] }) {
  const { msg, setMsg, router } = useRun();
  return (
    <div className="space-y-3">
      <form
        className="grid gap-2 sm:grid-cols-4"
        action={async (fd: FormData) => {
          const res = await preCreateTransferCredit(applicationId, {
            externalInstitution: String(fd.get("externalInstitution")),
            externalSubjectCode: String(fd.get("externalSubjectCode")),
            externalSubjectTitle: String(fd.get("externalSubjectTitle")),
            externalUnits: Number(fd.get("externalUnits")),
            externalGrade: String(fd.get("externalGrade")),
            externalSchoolYear: String(fd.get("externalSchoolYear")),
          });
          setMsg(res.ok ? "Transfer credit pre-created." : res.error.message);
          if (res.ok) router.refresh();
        }}
      >
        <p className="font-medium sm:col-span-4">Pre-create transfer credit (re-linked at conversion)</p>
        <label className="block space-y-1 text-sm">Institution<Input name="externalInstitution" required /></label>
        <label className="block space-y-1 text-sm">Subject code<Input name="externalSubjectCode" required /></label>
        <label className="block space-y-1 text-sm">Title<Input name="externalSubjectTitle" required /></label>
        <label className="block space-y-1 text-sm">Units<Input name="externalUnits" type="number" min={1} required /></label>
        <label className="block space-y-1 text-sm">Grade<Input name="externalGrade" required /></label>
        <label className="block space-y-1 text-sm">School year<Input name="externalSchoolYear" required placeholder="2025-2026" /></label>
        <div className="flex items-end"><Button type="submit" size="sm" variant="outline">Pre-create</Button></div>
      </form>
      <form
        className="flex flex-wrap items-end gap-2"
        action={async (fd: FormData) => {
          const res = await preApproveScholarshipGrant(applicationId, {
            scholarshipId: String(fd.get("scholarshipId")),
            academicYear: String(fd.get("academicYear")),
          });
          setMsg(res.ok ? "Scholarship pre-approved." : res.error.message);
          if (res.ok) router.refresh();
        }}
      >
        <label className="block space-y-1 text-sm">Scholarship<select name="scholarshipId" required className={selectCls}>{scholarships.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}</select></label>
        <label className="block space-y-1 text-sm">Academic year<Input name="academicYear" required placeholder="2026-2027" /></label>
        <Button type="submit" size="sm" variant="outline">Pre-approve grant</Button>
      </form>
      <Button
        size="sm" variant="secondary"
        onClick={async () => {
          const res = await checkShifteeStanding(applicationId);
          setMsg(res.ok ? `${res.data.clear ? "CLEAR" : "BLOCKED"} — ${res.data.detail}` : res.error.message);
          if (res.ok) router.refresh();
        }}
      >
        Check shiftee standing (holds + conduct)
      </Button>
      {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
    </div>
  );
}

export function ExamCreateForm({ cycles }: { cycles: { id: string; code: string }[] }) {
  const { msg, run } = useRun();
  async function onSubmit(formData: FormData) {
    await run("Exam created", () => createExam({
      cycleId: String(formData.get("cycleId")),
      name: String(formData.get("name")),
      examDate: new Date(String(formData.get("examDate"))).toISOString(),
      startTime: new Date(String(formData.get("startTime"))).toISOString(),
      endTime: new Date(String(formData.get("endTime"))).toISOString(),
      venue: String(formData.get("venue")),
      capacity: Number(formData.get("capacity")),
      maxScore: Number(formData.get("maxScore") || 100),
      passingScore: Number(formData.get("passingScore") || 60),
      instructions: String(formData.get("instructions") || "") || undefined,
    }));
  }
  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-3">
      <p className="font-semibold sm:col-span-3">Create entrance exam</p>
      <label className="block space-y-1 text-sm">Cycle<select name="cycleId" required className={selectCls}>{cycles.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Venue<Input name="venue" required /></label>
      <label className="block space-y-1 text-sm">Exam date<Input name="examDate" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">Start<Input name="startTime" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">End<Input name="endTime" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">Capacity<Input name="capacity" type="number" min={1} required /></label>
      <label className="block space-y-1 text-sm">Max score<Input name="maxScore" type="number" defaultValue={100} /></label>
      <label className="block space-y-1 text-sm">Passing score<Input name="passingScore" type="number" defaultValue={60} /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Instructions<Input name="instructions" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create exam</Button></div>
    </form>
  );
}

export function ExamAttendanceButtons({ examId, applicationId, attended }: { examId: string; applicationId: string; attended: boolean | null }) {
  const { run } = useRun();
  return (
    <span className="inline-flex gap-1">
      <Button size="sm" onClick={() => run("Marked attended", () => recordExamAttendance(examId, applicationId, true))}>Check in{attended === true ? " ✓" : ""}</Button>
      <Button size="sm" variant="outline" onClick={() => run("Marked no-show", () => recordExamAttendance(examId, applicationId, false))}>No-show</Button>
    </span>
  );
}

export function ScoreGrid({ examId, rows }: { examId: string; rows: { applicationId: string; label: string }[] }) {
  const router = useRouter();
  const [scores, setScores] = useState<Record<string, Record<string, string>>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const fields = ["verbalScore", "quantitativeScore", "scienceScore", "readingScore", "totalScore"] as const;
  async function save() {
    const payload = rows.map((r) => {
      const s = scores[r.applicationId] ?? {};
      const num = (k: string) => (s[k] !== undefined && s[k] !== "" ? Number(s[k]) : undefined);
      return {
        applicationId: r.applicationId,
        verbalScore: num("verbalScore"), quantitativeScore: num("quantitativeScore"),
        scienceScore: num("scienceScore"), readingScore: num("readingScore"),
        totalScore: Number(s.totalScore || 0),
      };
    }).filter((s) => s.totalScore > 0 || s.verbalScore !== undefined);
    const res = await releaseExamScores({ examId, scores: payload });
    setMsg(res.ok ? `Released ${res.data.released} score(s).` : res.error.message);
    if (res.ok) router.refresh();
  }
  return (
    <div className="space-y-2">
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Applicant</th>{fields.map((f) => <th key={f} className="p-2">{f.replace("Score", "")}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.applicationId} className="border-b last:border-0">
                <td className="p-2">{r.label}</td>
                {fields.map((f) => (
                  <td key={f} className="p-2">
                    <input
                      type="number" step="0.01" aria-label={`${f} for ${r.label}`} className="h-8 w-24 rounded-md border border-input bg-transparent px-2"
                      value={scores[r.applicationId]?.[f] ?? ""}
                      onChange={(e) => setScores((prev) => ({ ...prev, [r.applicationId]: { ...prev[r.applicationId], [f]: e.target.value } }))}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No registrations yet.</p>}
      </div>
      {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
      <Button onClick={() => void save()}>Release scores</Button>
    </div>
  );
}

export function InterviewScheduleForm({ applicationId, interviewers }: { applicationId: string; interviewers: { id: string; name: string; role: string }[] }) {
  const { msg, run } = useRun();
  async function onSubmit(formData: FormData) {
    const ids = interviewers.filter((i) => formData.get(`iv:${i.id}`) === "on").map((i) => i.id);
    await run("Interview scheduled", () => scheduleInterview(applicationId, {
      scheduledAt: new Date(String(formData.get("scheduledAt"))).toISOString(),
      durationMinutes: Number(formData.get("durationMinutes") || 30),
      interviewerIds: ids,
      venue: String(formData.get("venue") || "") || undefined,
      mode: String(formData.get("mode")),
      meetingUrl: String(formData.get("meetingUrl") || "") || undefined,
    }));
  }
  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-3">
      <p className="font-semibold sm:col-span-3">Schedule interview</p>
      <label className="block space-y-1 text-sm">When<Input name="scheduledAt" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">Duration (min)<Input name="durationMinutes" type="number" min={15} max={120} defaultValue={30} /></label>
      <label className="block space-y-1 text-sm">Mode<select name="mode" className={selectCls} defaultValue="IN_PERSON"><option>IN_PERSON</option><option>VIDEO_CALL</option><option>PHONE</option></select></label>
      <label className="block space-y-1 text-sm">Venue<Input name="venue" /></label>
      <label className="block space-y-1 text-sm">Meeting URL<Input name="meetingUrl" /></label>
      <fieldset className="sm:col-span-3">
        <legend className="text-sm font-medium">Interviewers</legend>
        <div className="flex flex-wrap gap-3">
          {interviewers.map((i) => (
            <label key={i.id} className="inline-flex items-center gap-1 text-sm">
              <input type="checkbox" name={`iv:${i.id}`} /> {i.name} ({i.role})
            </label>
          ))}
        </div>
      </fieldset>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Schedule</Button></div>
    </form>
  );
}

export function InterviewActions({ interviewId }: { interviewId: string }) {
  const { run } = useRun();
  return (
    <span className="inline-flex gap-1">
      <Button
        size="sm" variant="outline"
        onClick={async () => {
          const when = window.prompt("New date/time (YYYY-MM-DDTHH:mm)");
          if (!when) return;
          await run("Interview rescheduled", () => rescheduleInterview(interviewId, new Date(when).toISOString(), "Rescheduled by officer"));
        }}
      >
        Reschedule
      </Button>
      <Button
        size="sm" variant="ghost"
        onClick={async () => {
          const reason = window.prompt("Cancellation reason (required)");
          if (!reason?.trim()) return;
          await run("Interview cancelled", () => cancelInterview(interviewId, reason));
        }}
      >
        Cancel
      </Button>
    </span>
  );
}

export function InterviewResultForm({ interviewId }: { interviewId: string }) {
  const { msg, setMsg, router } = useRun();
  async function onSubmit(formData: FormData) {
    const res = await recordInterviewResult(interviewId, {
      attended: formData.get("attended") === "on",
      noShow: formData.get("noShow") === "on",
      overallScore: Number(formData.get("overallScore") || 0) || undefined,
      notes: String(formData.get("notes") || "") || undefined,
      recommendation: String(formData.get("recommendation") || "") || undefined,
    });
    setMsg(res.ok ? "Result recorded." : res.error.message);
    if (res.ok) router.refresh();
  }
  return (
    <form action={onSubmit} className="mt-2 flex flex-wrap items-end gap-2 border-t pt-2">
      <label className="inline-flex items-center gap-1 text-sm"><input type="checkbox" name="attended" defaultChecked /> Attended</label>
      <label className="inline-flex items-center gap-1 text-sm"><input type="checkbox" name="noShow" /> No-show</label>
      <label className="block space-y-1 text-sm">Overall score<Input name="overallScore" type="number" min={0} max={100} className="w-28" /></label>
      <label className="block space-y-1 text-sm">Recommendation<select name="recommendation" className={selectCls} defaultValue=""><option value="">—</option>{["STRONGLY_RECOMMEND", "RECOMMEND", "NEUTRAL", "NOT_RECOMMEND"].map((r) => <option key={r}>{r}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Notes<Input name="notes" className="w-56" /></label>
      <Button type="submit" size="sm" variant="outline">Record result</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function DecisionForm({ applicationId }: { applicationId: string }) {
  const { msg, setMsg, router } = useRun();
  async function onSubmit(formData: FormData) {
    const res = await recordDecision(applicationId, {
      decision: String(formData.get("decision")),
      rationale: String(formData.get("rationale")),
      conditions: String(formData.get("conditions") || "") || undefined,
      override: formData.get("override") === "on",
      targetProgram: String(formData.get("targetProgram") || "") || undefined,
    });
    setMsg(res.ok ? "Decision recorded." : res.error.message);
    if (res.ok) router.refresh();
  }
  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
      <p className="font-semibold sm:col-span-2">Record decision</p>
      <label className="block space-y-1 text-sm">Decision<select name="decision" className={selectCls} defaultValue="ADMIT">{["ADMIT", "REJECT", "WAITLIST", "CONDITIONAL_ADMIT", "DEFER", "TRANSFER_TO_ANOTHER_PROGRAM"].map((d) => <option key={d}>{d}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Transfer target program<Input name="targetProgram" /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Rationale (min 20 chars)<textarea name="rationale" required rows={3} className="w-full rounded-md border border-input bg-transparent px-2 py-1 text-sm" /></label>
      <label className="block space-y-1 text-sm">Conditions (CONDITIONAL_ADMIT)<Input name="conditions" /></label>
      <label className="inline-flex items-center gap-1 self-end text-sm"><input type="checkbox" name="override" /> Quota override (Admin only)</label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-2">{msg}</p>}
      <div className="sm:col-span-2"><Button type="submit" size="sm">Record decision</Button></div>
    </form>
  );
}

export function OfferActions({ applicationId, offerId, offersExpired }: { applicationId: string; offerId?: string; offersExpired?: boolean }) {
  const { run, msg } = useRun();
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Button
        size="sm"
        onClick={async () => {
          const days = window.prompt("Offer expiry in days", "30");
          const expiresAt = new Date(Date.now() + Number(days || 30) * 86400000).toISOString();
          await run("Offer issued", () => generateOffer(applicationId, { expiresAt }));
        }}
      >
        {offersExpired ? "Re-issue offer" : "Issue offer"}
      </Button>
      {offerId && (
        <Button
          size="sm" variant="destructive"
          onClick={async () => {
            const reason = window.prompt("Revocation reason (required)");
            if (!reason?.trim()) return;
            await run("Offer revoked", () => revokeOffer(offerId, reason));
          }}
        >
          Revoke
        </Button>
      )}
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function WaitlistActions({ applicationId }: { applicationId: string }) {
  const { run } = useRun();
  return (
    <Button
      size="sm" variant="destructive"
      onClick={async () => {
        const reason = window.prompt("Removal reason (required)");
        if (!reason?.trim()) return;
        await run("Removed from waitlist", () => removeFromWaitlist(applicationId, reason));
      }}
    >
      Remove
    </Button>
  );
}

export function ConvertActions({ applicationId, conversionId }: { applicationId: string; conversionId?: string }) {
  const { run, msg } = useRun();
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Button
        size="sm"
        onClick={async () => {
          const lrn = window.prompt("LRN override (leave blank to use applicant LRN)");
          await run("Converted to student", () => convertApplicantToStudent(applicationId, lrn?.trim() ? { lrnOverride: lrn.trim() } : {}));
        }}
      >
        Convert to student
      </Button>
      {conversionId && (
        <Button
          size="sm" variant="destructive"
          onClick={async () => {
            const reason = window.prompt("Reversal reason (required)");
            if (!reason?.trim()) return;
            await run("Conversion reversed", () => reverseConversion(conversionId, reason));
          }}
        >
          Reverse conversion
        </Button>
      )}
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
