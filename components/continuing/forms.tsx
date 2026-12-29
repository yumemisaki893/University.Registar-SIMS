"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  registerCEStudent, updatePRCLicense,
} from "@/lib/continuing/students";
import {
  createCEProgram, createCPEOffering, openEnrollment, closeEnrollment, cancelOffering, deactivateCEProgram,
} from "@/lib/continuing/programs";
import {
  enrollInOffering, cancelEnrollment, recordAttendance, recordAttendanceBulk, submitAssessmentScore,
  completeEnrollment, bulkCompleteOffering, submitFeedback,
} from "@/lib/continuing/enrollment";
import {
  recordCPDAccreditation, requestCPDAccreditationRenewal, markCPDAccreditationRenewed,
  createExternalCPDProvider, verifyExternalCPDProvider, submitExternalCPDRecord, verifyCPDRecord, generatePRCCPDReport,
} from "@/lib/continuing/cpd";
import {
  createLicensureProgram, createLicensureExamAttempt, recordExamResult, notifyPassers,
} from "@/lib/licensure/tracking";
import {
  createReviewProgram, enrollInReview, recordReviewAttendance, completeReviewEnrollment,
} from "@/lib/licensure/review";
import {
  submitETEEAPApplication, reviewApplication, appointAssessmentPanel, scheduleAssessment, recordAssessment,
  proposeEquivalencyEntry, assessEquivalencyEntry, recordPanelDeliberation, recordETEEAPDecision,
  convertETEEAPApplicantToStudent, withdrawETEEAPApplication,
} from "@/lib/eteeap/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";
type Res = { ok: boolean; error?: { message: string } };

export function useCERun() {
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

const gridForm = "grid gap-2 rounded-md border p-3 sm:grid-cols-3";
const num = (fd: FormData, k: string) => { const v = fd.get(k); return v === null || v === "" ? undefined : Number(v); };
const str = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? "").trim(); return v || undefined; };

// ── CE students ──────────────────────────────────────────────────────────────
export function CEStudentRegisterForm() {
  const { run, msg } = useCERun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("CE student registered", () => registerCEStudent({
        email: String(fd.get("email")), firstName: String(fd.get("firstName")), lastName: String(fd.get("lastName")),
        middleName: str(fd, "middleName"), phone: str(fd, "phone"), dateOfBirth: str(fd, "dateOfBirth"),
        employer: str(fd, "employer"), jobTitle: str(fd, "jobTitle"),
        prcLicenseNumber: str(fd, "prcLicenseNumber"), prcLicenseType: str(fd, "prcLicenseType"),
        prcLicenseExpiresAt: str(fd, "prcLicenseExpiresAt"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Register CE student</p>
      <label className="block space-y-1 text-sm">Email<Input name="email" type="email" required /></label>
      <label className="block space-y-1 text-sm">First name<Input name="firstName" required /></label>
      <label className="block space-y-1 text-sm">Last name<Input name="lastName" required /></label>
      <label className="block space-y-1 text-sm">Middle name<Input name="middleName" /></label>
      <label className="block space-y-1 text-sm">Phone<Input name="phone" /></label>
      <label className="block space-y-1 text-sm">Date of birth<Input name="dateOfBirth" type="date" /></label>
      <label className="block space-y-1 text-sm">Employer<Input name="employer" /></label>
      <label className="block space-y-1 text-sm">Job title<Input name="jobTitle" /></label>
      <label className="block space-y-1 text-sm">PRC license #<Input name="prcLicenseNumber" /></label>
      <label className="block space-y-1 text-sm">PRC license type<Input name="prcLicenseType" placeholder="RN, CPA…" /></label>
      <label className="block space-y-1 text-sm">License expiry<Input name="prcLicenseExpiresAt" type="date" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Register</Button></div>
    </form>
  );
}

export function PRCLicenseForm({ ceStudentId }: { ceStudentId: string }) {
  const { run, msg } = useCERun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("PRC license updated", () => updatePRCLicense(ceStudentId, {
        number: String(fd.get("number")), type: String(fd.get("type")), expiresAt: str(fd, "expiresAt"),
      }));
    }}>
      <label className="block space-y-1 text-sm">License #<Input name="number" required /></label>
      <label className="block space-y-1 text-sm">Type<Input name="type" required /></label>
      <label className="block space-y-1 text-sm">Expiry<Input name="expiresAt" type="date" /></label>
      <Button type="submit" size="sm" variant="outline">Update PRC license</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

// ── Programs & offerings ─────────────────────────────────────────────────────
export function CEProgramForm() {
  const { run, msg } = useCERun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("CE program created", () => createCEProgram({
        code: String(fd.get("code")), title: String(fd.get("title")),
        category: String(fd.get("category")), deliveryMode: String(fd.get("deliveryMode") || "ONLINE"),
        durationHours: Number(fd.get("durationHours")), cpdUnits: Number(fd.get("cpdUnits") || 0),
        cpdUnitType: str(fd, "cpdUnitType"), cpdCompetencyArea: str(fd, "cpdCompetencyArea"),
        prcProfession: str(fd, "prcProfession"),
        learningOutcomesJson: String(fd.get("outcomes") || "").split("\n").filter(Boolean).map((o) => ({ outcome: o })),
        assessmentMethod: str(fd, "assessmentMethod"), passingCriteria: str(fd, "passingCriteria"),
        fee: Number(fd.get("fee") || 0),
        minimumAttendancePercent: Number(fd.get("minAttendance") || 80),
        credentialsEnabled: fd.get("credentialsEnabled") === "on",
      }));
    }}>
      <p className="font-semibold sm:col-span-3">New CE / CPD program</p>
      <label className="block space-y-1 text-sm">Code<Input name="code" required placeholder="CPE-NURSING-CPD-2026" /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Category<select name="category" className={selectCls} defaultValue="PROFESSIONAL_DEVELOPMENT">{["PROFESSIONAL_DEVELOPMENT", "TECHNICAL_SKILLS", "BUSINESS_MANAGEMENT", "HEALTHCARE", "EDUCATION", "LAW_AND_GOVERNANCE", "LANGUAGE", "ARTS_AND_HUMANITIES", "IT_AND_COMPUTING", "CUSTOM_SHORT_COURSE"].map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Delivery mode<select name="deliveryMode" className={selectCls} defaultValue="ONLINE">{["IN_PERSON", "ONLINE", "HYBRID", "BLENDED", "SELF_PACED"].map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Duration hours<Input name="durationHours" type="number" min={1} required /></label>
      <label className="block space-y-1 text-sm">CPD units<Input name="cpdUnits" type="number" min={0} step="0.5" defaultValue={0} /></label>
      <label className="block space-y-1 text-sm">CPD unit type<select name="cpdUnitType" className={selectCls} defaultValue=""><option value="">— none —</option>{["FORMAL_EDUCATION", "NON_FORMAL_LEARNING", "PROFESSIONAL_WORK", "EXPERIENCE", "SELF_DIRECTED_LEARNING"].map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="block space-y-1 text-sm">PRC profession<Input name="prcProfession" placeholder="NURSING, ACCOUNTANCY…" /></label>
      <label className="block space-y-1 text-sm">Competency area<Input name="cpdCompetencyArea" /></label>
      <label className="block space-y-1 text-sm">Fee (PHP)<Input name="fee" type="number" min={0} step="0.01" defaultValue={0} /></label>
      <label className="block space-y-1 text-sm">Min attendance %<Input name="minAttendance" type="number" min={0} max={100} defaultValue={80} /></label>
      <label className="block space-y-1 text-sm">Assessment method<select name="assessmentMethod" className={selectCls} defaultValue=""><option value="">— none —</option>{["EXAM", "PROJECT", "ATTENDANCE", "PORTFOLIO"].map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Passing criteria<Input name="passingCriteria" /></label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="credentialsEnabled" /> Also issue Phase 13 verifiable credential on completion (degree-linked learners)</label>
      <label className="block space-y-1 text-sm sm:col-span-3">Learning outcomes (one per line)<textarea name="outcomes" rows={3} className={selectCls} /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create program</Button></div>
    </form>
  );
}

export function DeactivateProgramButton({ id }: { id: string }) {
  const { run } = useCERun();
  return <Button size="sm" variant="outline" onClick={async () => { const r = window.prompt("Deactivation reason"); if (r) await run("Program deactivated", () => deactivateCEProgram(id, r)); }}>Deactivate</Button>;
}

export function OfferingForm({ programId }: { programId: string }) {
  const { run, msg } = useCERun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Offering created", () => createCPEOffering(programId, {
        offeringCode: String(fd.get("offeringCode")),
        startDate: String(fd.get("startDate")), endDate: String(fd.get("endDate")),
        venue: str(fd, "venue"), meetingUrl: str(fd, "meetingUrl"),
        instructorIdsJson: String(fd.get("instructors") || "").split(",").map((s) => s.trim()).filter(Boolean),
        capacity: Number(fd.get("capacity")),
        freeOffering: fd.get("freeOffering") === "on",
        enrollmentCloseAt: str(fd, "enrollmentCloseAt"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">New offering</p>
      <label className="block space-y-1 text-sm">Offering code<Input name="offeringCode" required /></label>
      <label className="block space-y-1 text-sm">Capacity<Input name="capacity" type="number" min={1} required /></label>
      <label className="block space-y-1 text-sm">Start<Input name="startDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">End<Input name="endDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">Enrollment close<Input name="enrollmentCloseAt" type="date" /></label>
      <label className="block space-y-1 text-sm">Venue<Input name="venue" /></label>
      <label className="block space-y-1 text-sm">Meeting URL<Input name="meetingUrl" type="url" /></label>
      <label className="block space-y-1 text-sm">Instructor faculty IDs (comma-separated)<Input name="instructors" /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="freeOffering" /> Free offering</label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create offering</Button></div>
    </form>
  );
}

export function OfferingButtons({ offeringId, status }: { offeringId: string; status: string }) {
  const { run, msg } = useCERun();
  return (
    <span className="inline-flex flex-wrap gap-1">
      {status === "PLANNED" && <Button size="sm" onClick={() => void run("Enrollment opened", () => openEnrollment(offeringId))}>Open enrollment</Button>}
      {status === "OPEN" && <Button size="sm" variant="outline" onClick={() => void run("Enrollment closed", () => closeEnrollment(offeringId))}>Close enrollment</Button>}
      {(status === "OPEN" || status === "PLANNED") && <Button size="sm" variant="outline" onClick={() => void run("Offering bulk-completed", () => bulkCompleteOffering(offeringId))}>Bulk complete</Button>}
      {status !== "CANCELLED" && <Button size="sm" variant="destructive" onClick={async () => { const r = window.prompt("Cancellation reason"); if (r) await run("Offering cancelled", () => cancelOffering(offeringId, r)); }}>Cancel offering</Button>}
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

// ── Enrollment lifecycle ─────────────────────────────────────────────────────
export function EnrollOfferingButton({ offeringId, ceStudentId, studentId, free, fee }: { offeringId: string; ceStudentId: string; studentId?: string | null; free: boolean; fee: number }) {
  const { run, msg } = useCERun();
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button size="sm" onClick={async () => {
        let feePaid = free;
        let paymentReference: string | undefined;
        if (!free) {
          const confirm = window.confirm(`Fee is PHP ${fee}. Mark as paid with a payment reference?`);
          if (!confirm) return;
          feePaid = true;
          paymentReference = window.prompt("Payment reference") ?? undefined;
        }
        await run("Enrolled", () => enrollInOffering(offeringId, { ceStudentId, studentId: studentId ?? undefined, feePaid, paymentReference }));
      }}>Enroll{free ? "" : ` (PHP ${fee.toLocaleString()})`}</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function EnrollmentActions({ enrollmentId, status }: { enrollmentId: string; status: string }) {
  const { run, msg } = useCERun();
  return (
    <span className="inline-flex flex-wrap gap-1">
      {status !== "COMPLETED" && status !== "CANCELLED" && <Button size="sm" variant="outline" onClick={async () => { const r = window.prompt("Cancellation reason"); if (r) await run("Enrollment cancelled", () => cancelEnrollment(enrollmentId, r)); }}>Cancel</Button>}
      {status !== "COMPLETED" && status !== "CANCELLED" && <Button size="sm" onClick={() => void run("Enrollment completed", () => completeEnrollment(enrollmentId))}>Complete</Button>}
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function AttendanceForm({ enrollmentId, offeringId }: { enrollmentId?: string; offeringId?: string }) {
  const { run, msg } = useCERun();
  if (offeringId) {
    return (
      <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
        const rows = JSON.parse(String(fd.get("rows") || "[]")) as Array<{ enrollmentId: string; status: string; minutesAttended?: number }>;
        await run("Attendance recorded (bulk)", () => recordAttendanceBulk(offeringId, String(fd.get("date")), rows));
      }}>
        <label className="block space-y-1 text-sm">Session date<Input name="date" type="date" required /></label>
        <label className="block space-y-1 text-sm sm:min-w-[420px]">Rows JSON (enrollmentId, status, minutesAttended)<Input name="rows" required placeholder='[{"enrollmentId":"…","status":"PRESENT"}]' /></label>
        <Button type="submit" size="sm" variant="outline">Record bulk attendance</Button>
        {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
      </form>
    );
  }
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Attendance recorded", () => recordAttendance(enrollmentId!, String(fd.get("date")), {
        status: String(fd.get("status")), minutesAttended: num(fd, "minutes"), sessionTopic: str(fd, "topic"),
        sessionMinutes: num(fd, "sessionMinutes"),
      }));
    }}>
      <label className="block space-y-1 text-sm">Session date<Input name="date" type="date" required /></label>
      <label className="block space-y-1 text-sm">Status<select name="status" className={selectCls} defaultValue="PRESENT">{["PRESENT", "ABSENT", "LATE", "EXCUSED", "PARTIAL"].map((s) => <option key={s}>{s}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Minutes attended<Input name="minutes" type="number" min={0} /></label>
      <label className="block space-y-1 text-sm">Session minutes<Input name="sessionMinutes" type="number" min={1} /></label>
      <label className="block space-y-1 text-sm">Topic<Input name="topic" /></label>
      <Button type="submit" size="sm" variant="outline">Record attendance</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function AssessmentScoreForm({ enrollmentId }: { enrollmentId: string }) {
  const { run, msg } = useCERun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Assessment score recorded", () => submitAssessmentScore(enrollmentId, { score: Number(fd.get("score")), result: String(fd.get("result")) }));
    }}>
      <label className="block space-y-1 text-sm">Score (0–100)<Input name="score" type="number" min={0} max={100} required /></label>
      <label className="block space-y-1 text-sm">Result<select name="result" className={selectCls} defaultValue="PASSED">{["PASSED", "FAILED", "INCOMPLETE"].map((s) => <option key={s}>{s}</option>)}</select></label>
      <Button type="submit" size="sm" variant="outline">Record score</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function FeedbackForm({ enrollmentId }: { enrollmentId: string }) {
  const { run, msg } = useCERun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Feedback submitted", () => submitFeedback(enrollmentId, { score: Number(fd.get("score")), text: str(fd, "text") }));
    }}>
      <label className="block space-y-1 text-sm">Score (1–5)<Input name="score" type="number" min={1} max={5} required /></label>
      <label className="block space-y-1 text-sm">Comments<Input name="text" /></label>
      <Button type="submit" size="sm" variant="outline">Submit feedback</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

// ── CPD accreditation / external records ─────────────────────────────────────
export function AccreditationForm({ programId }: { programId: string }) {
  const { run, msg } = useCERun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Accreditation recorded", () => recordCPDAccreditation(programId, {
        prcAccreditationNumber: String(fd.get("number")), prcAccreditedUnits: Number(fd.get("units")),
        accreditedDate: String(fd.get("accreditedDate")), expiresAt: String(fd.get("expiresAt")),
        prcProfession: String(fd.get("profession")), competencyArea: str(fd, "competency"),
        accreditationBlobUrl: str(fd, "blob"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Record PRC CPD accreditation</p>
      <label className="block space-y-1 text-sm">Accreditation #<Input name="number" required /></label>
      <label className="block space-y-1 text-sm">Accredited units<Input name="units" type="number" min={0.01} step="0.5" required /></label>
      <label className="block space-y-1 text-sm">Profession<Input name="profession" required placeholder="NURSING" /></label>
      <label className="block space-y-1 text-sm">Accredited date<Input name="accreditedDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">Expires<Input name="expiresAt" type="date" required /></label>
      <label className="block space-y-1 text-sm">Competency area<Input name="competency" /></label>
      <label className="block space-y-1 text-sm">Certificate URL<Input name="blob" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Record accreditation</Button></div>
    </form>
  );
}

export function AccreditationRenewalButtons({ id, status }: { id: string; status: string }) {
  const { run, msg } = useCERun();
  return (
    <span className="inline-flex flex-wrap gap-1">
      {status === "ACTIVE" && <Button size="sm" variant="outline" onClick={() => void run("Renewal requested", () => requestCPDAccreditationRenewal(id))}>Request renewal</Button>}
      {status === "RENEWAL_PENDING" && <Button size="sm" onClick={async () => { const d = window.prompt("New expiry (YYYY-MM-DD)"); if (d) await run("Accreditation renewed", () => markCPDAccreditationRenewed(id, { newExpiresAt: d })); }}>Mark renewed</Button>}
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function ExternalProviderForm() {
  const { run, msg } = useCERun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("External provider created", () => createExternalCPDProvider({
        name: String(fd.get("name")), contactEmail: String(fd.get("email")),
        description: str(fd, "description"), contactPhone: str(fd, "phone"), website: str(fd, "website"),
        prcAccreditationNumber: str(fd, "accreditation"), prcAccreditedUntil: str(fd, "until"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">New external CPD provider</p>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Contact email<Input name="email" type="email" required /></label>
      <label className="block space-y-1 text-sm">Phone<Input name="phone" /></label>
      <label className="block space-y-1 text-sm">PRC accreditation #<Input name="accreditation" /></label>
      <label className="block space-y-1 text-sm">Accredited until<Input name="until" type="date" /></label>
      <label className="block space-y-1 text-sm">Website<Input name="website" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create provider</Button></div>
    </form>
  );
}

export function VerifyProviderButton({ id }: { id: string }) {
  const { run } = useCERun();
  return <Button size="sm" onClick={async () => { const n = window.prompt("PRC accreditation number (optional)"); await run("Provider verified", () => verifyExternalCPDProvider(id, n ? { accreditationNumber: n } : {})); }}>Verify provider</Button>;
}

export function ExternalCPDSubmitForm({ ceStudentId, providers, programs }: { ceStudentId: string; providers: Array<{ id: string; name: string; isVerified: boolean }>; programs: Array<{ id: string; code: string; title: string; prcProfession: string | null }> }) {
  const { run, msg } = useCERun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("External CPD submitted for verification", () => submitExternalCPDRecord(ceStudentId, {
        programId: String(fd.get("programId")),
        externalProviderId: str(fd, "providerId"),
        source: String(fd.get("providerId")) ? "EXTERNAL_PROVIDER" : "SELF_REPORTED",
        units: Number(fd.get("units")), unitType: str(fd, "unitType"),
        prcProfession: String(fd.get("prcProfession")), activityDate: String(fd.get("activityDate")),
        title: String(fd.get("title")), description: str(fd, "description"),
        certificateBlobUrl: str(fd, "certificate"), certificateNumber: str(fd, "certificateNumber"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Submit external CPD record (counts only after PRC liaison verification)</p>
      <label className="block space-y-1 text-sm">Program (nearest match)<select name="programId" className={selectCls} required>{programs.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.title}</option>)}</select></label>
      <label className="block space-y-1 text-sm">External provider<select name="providerId" className={selectCls} defaultValue=""><option value="">— self-reported —</option>{providers.map((p) => <option key={p.id} value={p.id}>{p.name}{p.isVerified ? "" : " (UNVERIFIED)"}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Units<Input name="units" type="number" min={0.01} step="0.5" required /></label>
      <label className="block space-y-1 text-sm">Unit type<select name="unitType" className={selectCls} defaultValue=""><option value="">—</option>{["FORMAL_EDUCATION", "NON_FORMAL_LEARNING", "PROFESSIONAL_WORK", "EXPERIENCE", "SELF_DIRECTED_LEARNING"].map((s) => <option key={s}>{s}</option>)}</select></label>
      <label className="block space-y-1 text-sm">PRC profession<Input name="prcProfession" required /></label>
      <label className="block space-y-1 text-sm">Activity date<Input name="activityDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">Certificate #<Input name="certificateNumber" /></label>
      <label className="block space-y-1 text-sm">Certificate URL<Input name="certificate" /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Description<Input name="description" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Submit for verification</Button></div>
    </form>
  );
}

export function VerifyCPDRecordButtons({ recordId }: { recordId: string }) {
  const { run } = useCERun();
  return (
    <span className="inline-flex gap-1">
      <Button size="sm" onClick={async () => { const n = window.prompt("Verification note (optional)"); await run("CPD record verified", () => verifyCPDRecord(recordId, { verified: true, verificationNote: n ?? undefined })); }}>Verify</Button>
      <Button size="sm" variant="outline" onClick={() => void run("CPD record rejected", () => verifyCPDRecord(recordId, { verified: false }))}>Reject</Button>
    </span>
  );
}

export function PRCReportButton({ ceStudentId, prcProfession }: { ceStudentId: string; prcProfession: string }) {
  const { run, msg, setMsg } = useCERun();
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" onClick={async () => {
        const end = new Date();
        const start = new Date(end.getTime() - 3 * 365 * 86400000);
        await run("PRC CPD report generated", async () => {
          const res = await generatePRCCPDReport({ ceStudentId, prcProfession, periodStart: start.toISOString(), periodEnd: end.toISOString() });
          if (res.ok) {
            const blob = new Blob([res.data.csv], { type: "text/csv" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `prc-cpd-report-${ceStudentId}.csv`;
            a.click();
            URL.revokeObjectURL(url);
            setMsg(`Report downloaded: ${res.data.totalUnits} verified units across ${res.data.recordCount} records. Upload manually to the PRC portal (no PRC API).`);
          }
          return res;
        });
      }}>Generate PRC CPD report (CSV)</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

// ── Licensure ────────────────────────────────────────────────────────────────
export function LicensureProgramForm() {
  const { run, msg } = useCERun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Licensure program created", () => createLicensureProgram({
        program: String(fd.get("program")), prcExamName: String(fd.get("prcExamName")), prcBoard: String(fd.get("prcBoard")),
        licenseAbbreviation: String(fd.get("abbr")), examFrequency: String(fd.get("frequency")),
        typicalExamMonthsJson: String(fd.get("months") || "").split(",").map((s) => Number(s.trim())).filter(Boolean),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">New licensure program</p>
      <label className="block space-y-1 text-sm">Program<Input name="program" required placeholder="BS Nursing" /></label>
      <label className="block space-y-1 text-sm">PRC exam name<Input name="prcExamName" required /></label>
      <label className="block space-y-1 text-sm">Board<Input name="prcBoard" required /></label>
      <label className="block space-y-1 text-sm">License abbr.<Input name="abbr" required placeholder="RN" /></label>
      <label className="block space-y-1 text-sm">Frequency<select name="frequency" className={selectCls}><option>TWICE_YEARLY</option><option>ANNUALLY</option><option>THREE_TIMES_YEARLY</option></select></label>
      <label className="block space-y-1 text-sm">Exam months (1–12, comma-separated)<Input name="months" placeholder="5, 11" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create licensure program</Button></div>
    </form>
  );
}

export function ExamAttemptForm({ studentId, programs }: { studentId: string; programs: Array<{ id: string; prcExamName: string }> }) {
  const { run, msg } = useCERun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Exam attempt created", () => createLicensureExamAttempt(studentId, {
        licensureProgramId: String(fd.get("programId")), examDate: String(fd.get("examDate")),
        examVenue: str(fd, "venue"), isFirstTimeTaker: fd.get("firstTaker") === "on",
      }));
    }}>
      <label className="block space-y-1 text-sm">Exam<select name="programId" className={selectCls} required>{programs.map((p) => <option key={p.id} value={p.id}>{p.prcExamName}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Exam date<Input name="examDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">Venue<Input name="venue" /></label>
      <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="firstTaker" defaultChecked /> First-time taker</label>
      <Button type="submit" size="sm" variant="outline">Create attempt</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function ExamResultForm({ attemptId }: { attemptId: string }) {
  const { run, msg } = useCERun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Exam result recorded", () => recordExamResult(attemptId, {
        result: String(fd.get("result")), overallRating: num(fd, "rating"), passingScore: num(fd, "passing"),
        licenseNumber: str(fd, "license"), licenseIssuedAt: str(fd, "issuedAt"), licenseExpiresAt: str(fd, "expiresAt"),
        remarks: str(fd, "remarks"),
      }));
    }}>
      <label className="block space-y-1 text-sm">Result<select name="result" className={selectCls} defaultValue="PASSED">{["PASSED", "FAILED", "CONDITIONAL", "DEFERRED"].map((s) => <option key={s}>{s}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Overall rating<Input name="rating" type="number" min={0} max={100} step="0.01" /></label>
      <label className="block space-y-1 text-sm">Passing score<Input name="passing" type="number" min={0} max={100} step="0.01" /></label>
      <label className="block space-y-1 text-sm">License # (required if PASSED)<Input name="license" /></label>
      <label className="block space-y-1 text-sm">Issued<Input name="issuedAt" type="date" /></label>
      <label className="block space-y-1 text-sm">Expires<Input name="expiresAt" type="date" /></label>
      <Button type="submit" size="sm" variant="outline">Record result</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function NotifyPassersButton({ licensureProgramId, examDate }: { licensureProgramId: string; examDate: string }) {
  const { run, msg } = useCERun();
  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" variant="outline" onClick={() => void run("Passers notified", () => notifyPassers(licensureProgramId, examDate))}>Notify passers</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function ReviewProgramForm({ programs }: { programs: Array<{ id: string; prcExamName: string }> }) {
  const { run, msg } = useCERun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Review program created", () => createReviewProgram({
        name: String(fd.get("name")), licensureProgramId: String(fd.get("programId")), provider: String(fd.get("provider")),
        startDate: String(fd.get("startDate")), endDate: String(fd.get("endDate")),
        fee: num(fd, "fee"), venue: str(fd, "venue"), isOnline: fd.get("online") === "on",
        capacity: num(fd, "capacity"),
        instructorIdsJson: String(fd.get("instructors") || "").split(",").map((s) => s.trim()).filter(Boolean),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">New board review program</p>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Licensure program<select name="programId" className={selectCls} required>{programs.map((p) => <option key={p.id} value={p.id}>{p.prcExamName}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Provider<Input name="provider" required defaultValue="In-house" /></label>
      <label className="block space-y-1 text-sm">Start<Input name="startDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">End<Input name="endDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">Fee<Input name="fee" type="number" min={0} step="0.01" /></label>
      <label className="block space-y-1 text-sm">Venue<Input name="venue" /></label>
      <label className="block space-y-1 text-sm">Capacity<Input name="capacity" type="number" min={1} /></label>
      <label className="block space-y-1 text-sm">Instructor faculty IDs<Input name="instructors" /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="online" /> Online</label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create review program</Button></div>
    </form>
  );
}

export function ReviewEnrollButton({ studentId, reviewProgramId }: { studentId: string; reviewProgramId: string }) {
  const { run, msg } = useCERun();
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button size="sm" onClick={() => void run("Enrolled in review program", () => enrollInReview(studentId, reviewProgramId))}>Enroll</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function ReviewAttendanceForm({ enrollmentId }: { enrollmentId: string }) {
  const { run, msg } = useCERun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Review attendance recorded", () => recordReviewAttendance(enrollmentId, { attended: fd.get("attended") === "on", attendanceCount: Number(fd.get("count") || 0) }));
    }}>
      <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="attended" defaultChecked /> Attended</label>
      <label className="block space-y-1 text-sm">Sessions attended<Input name="count" type="number" min={0} defaultValue={0} /></label>
      <Button type="submit" size="sm" variant="outline">Record</Button>
      <Button size="sm" variant="secondary" onClick={(e) => { e.preventDefault(); void run("Review completed", () => completeReviewEnrollment(enrollmentId)); }}>Complete review</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

// ── ETEEAP ───────────────────────────────────────────────────────────────────
export function EteeapApplyForm({ curricula }: { curricula: Array<{ id: string; program: string; version: string }> }) {
  const { run, msg, setMsg } = useCERun();
  return (
    <form className={gridForm} action={async (fd) => {
      const levels = String(fd.get("priorEducation") || "").split("\n").filter(Boolean).map((line) => {
        const [level, institution, year, credential] = line.split("|").map((s) => s.trim());
        return { level: level || "HIGH_SCHOOL", institution, yearGraduated: year ? Number(year) : undefined, credential };
      });
      await run("ETEEAP application submitted", async () => {
        const res = await submitETEEAPApplication({
          applicantName: String(fd.get("applicantName")), applicantEmail: String(fd.get("applicantEmail")),
          applicantPhone: str(fd, "applicantPhone"), dateOfBirth: String(fd.get("dateOfBirth")),
          address: str(fd, "address"),
          targetProgram: String(fd.get("targetProgram")), targetCurriculumId: String(fd.get("targetCurriculumId")),
          currentJobTitle: String(fd.get("currentJobTitle")), currentEmployer: String(fd.get("currentEmployer")),
          yearsOfWorkExperience: Number(fd.get("yearsOfWorkExperience")),
          priorEducationJson: levels,
          priorLearningSummary: String(fd.get("priorLearningSummary")),
          portfolioBlobUrl: str(fd, "portfolioBlobUrl"),
        });
        if (res.ok) setMsg(`Application submitted: ${res.data.applicationNumber}. Track it at /eteeap/${res.data.applicationNumber}.`);
        return res;
      });
    }}>
      <p className="font-semibold sm:col-span-3">Start your ETEEAP application</p>
      <label className="block space-y-1 text-sm">Full name<Input name="applicantName" required /></label>
      <label className="block space-y-1 text-sm">Email<Input name="applicantEmail" type="email" required /></label>
      <label className="block space-y-1 text-sm">Phone<Input name="applicantPhone" /></label>
      <label className="block space-y-1 text-sm">Date of birth<Input name="dateOfBirth" type="date" required /></label>
      <label className="block space-y-1 text-sm">Target program<Input name="targetProgram" required placeholder="BS Computer Science" /></label>
      <label className="block space-y-1 text-sm">Target curriculum<select name="targetCurriculumId" className={selectCls} required>{curricula.map((c) => <option key={c.id} value={c.id}>{c.program} — {c.version}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Current job title<Input name="currentJobTitle" required /></label>
      <label className="block space-y-1 text-sm">Current employer<Input name="currentEmployer" required /></label>
      <label className="block space-y-1 text-sm">Years of work experience<Input name="yearsOfWorkExperience" type="number" min={0} required /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Prior education — one per line as Level | Institution | Year | Credential (must include HIGH_SCHOOL)<textarea name="priorEducation" required rows={3} className={selectCls} placeholder={"HIGH_SCHOOL | Mabini HS | 2008 | Diploma"} /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Prior learning summary<textarea name="priorLearningSummary" required rows={4} className={selectCls} /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Portfolio URL (optional)<Input name="portfolioBlobUrl" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Submit application</Button></div>
    </form>
  );
}

export function EteeapReviewButtons({ applicationId }: { applicationId: string }) {
  const { run, msg } = useCERun();
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Button size="sm" variant="outline" onClick={() => void run("Moved to document review", () => reviewApplication(applicationId, { status: "DOCUMENT_REVIEW" }))}>Document review</Button>
      <Button size="sm" variant="outline" onClick={() => void run("Moved to assessment scheduled", () => reviewApplication(applicationId, { status: "ASSESSMENT_SCHEDULED" }))}>Assessment scheduled</Button>
      <Button size="sm" variant="destructive" onClick={async () => { const n = window.prompt("Rejection notes"); if (n) await run("Application rejected", () => reviewApplication(applicationId, { status: "REJECTED", reviewNotes: n })); }}>Reject</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function PanelAppointForm({ applicationId, assessors }: { applicationId: string; assessors: Array<{ id: string; label: string }> }) {
  const { run, msg } = useCERun();
  return (
    <form className="space-y-2 rounded-md border p-3" action={async (fd) => {
      const ids = assessors.map((a) => a.id).filter((id) => fd.get(`panel-${id}`) === "on");
      await run("Panel appointed", () => appointAssessmentPanel(applicationId, ids));
    }}>
      <p className="font-semibold">Appoint assessment panel (ETEEAP assessors only, min 3)</p>
      <div className="flex flex-wrap gap-3">
        {assessors.map((a) => (
          <label key={a.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name={`panel-${a.id}`} /> {a.label}</label>
        ))}
      </div>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
      <div><Button type="submit" size="sm">Appoint panel</Button></div>
    </form>
  );
}

export function ScheduleAssessmentForm({ applicationId, assessors }: { applicationId: string; assessors: Array<{ id: string; label: string }> }) {
  const { run, msg } = useCERun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Assessment scheduled", () => scheduleAssessment(applicationId, {
        assessments: [{
          type: String(fd.get("type")) as "PORTFOLIO_REVIEW", assessorId: String(fd.get("assessorId")),
          date: new Date(String(fd.get("date"))), venue: str(fd, "venue"), mode: String(fd.get("mode") || "IN_PERSON") as "IN_PERSON",
        }],
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Schedule assessment</p>
      <label className="block space-y-1 text-sm">Type<select name="type" className={selectCls}>{["PORTFOLIO_REVIEW", "INTERVIEW", "WRITTEN_EXAM", "PRACTICAL_DEMONSTRATION", "SUPERVISED_SITE_VISIT"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Assessor<select name="assessorId" className={selectCls} required>{assessors.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Date<Input name="date" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">Venue<Input name="venue" /></label>
      <label className="block space-y-1 text-sm">Mode<select name="mode" className={selectCls}>{["IN_PERSON", "VIDEO_CALL", "HYBRID"].map((m) => <option key={m}>{m}</option>)}</select></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Schedule</Button></div>
    </form>
  );
}

export function RecordAssessmentForm({ assessmentId }: { assessmentId: string }) {
  const { run, msg } = useCERun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Assessment recorded", () => recordAssessment(assessmentId, {
        evidenceReviewedJson: String(fd.get("evidence") || "").split("\n").filter(Boolean),
        assessmentNotes: String(fd.get("notes")), recommendations: str(fd, "recommendations"),
        score: num(fd, "score"), overallRating: String(fd.get("overallRating")), result: String(fd.get("result")),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Record assessment result</p>
      <label className="block space-y-1 text-sm">Overall rating<select name="overallRating" className={selectCls}>{["EXCELLENT", "SATISFACTORY", "NEEDS_DEVELOPMENT", "NOT_READY"].map((s) => <option key={s}>{s}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Result<select name="result" className={selectCls}>{["PASSED", "FAILED", "RECOMMENDED_FOR_EQUIVALENCY", "PARTIALLY_RECOMMENDED"].map((s) => <option key={s}>{s}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Score<Input name="score" type="number" step="0.01" /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Evidence reviewed (one ref per line)<textarea name="evidence" rows={2} className={selectCls} /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Assessment notes<textarea name="notes" required rows={3} className={selectCls} /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Recommendations<Input name="recommendations" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Record assessment</Button></div>
    </form>
  );
}

export function EquivalencyProposeForm({ applicationId, subjects }: { applicationId: string; subjects: Array<{ id: string; label: string }> }) {
  const { run, msg } = useCERun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Equivalency entry proposed", () => proposeEquivalencyEntry(applicationId, {
        subjectId: str(fd, "subjectId"), equivalencyDescription: String(fd.get("description")),
        priorLearningSource: String(fd.get("source")), hoursCompleted: num(fd, "hours"),
        creditUnits: num(fd, "creditUnits"), gradeEquivalent: str(fd, "grade"),
        evidenceBlobUrlsJson: String(fd.get("evidence") || "").split("\n").filter(Boolean),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Propose equivalency entry</p>
      <label className="block space-y-1 text-sm">Subject<select name="subjectId" className={selectCls} defaultValue=""><option value="">— unmapped —</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Source<select name="source" className={selectCls}>{["WORK_EXPERIENCE", "PROFESSIONAL_CERT", "NON_FORMAL_TRAINING"].map((s) => <option key={s}>{s}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Credit units<Input name="creditUnits" type="number" min={0} /></label>
      <label className="block space-y-1 text-sm">Hours completed<Input name="hours" type="number" min={0} /></label>
      <label className="block space-y-1 text-sm">Grade equivalent<Input name="grade" placeholder="3.0 or PASS" /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Description<Input name="description" required /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Evidence URLs (one per line)<textarea name="evidence" rows={2} className={selectCls} /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Propose entry</Button></div>
    </form>
  );
}

export function EquivalencyAssessForm({ entryId }: { entryId: string }) {
  const { run, msg } = useCERun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Equivalency assessed", () => assessEquivalencyEntry(entryId, {
        assessmentResult: String(fd.get("result")), assessmentNotes: str(fd, "notes"),
        creditUnits: num(fd, "creditUnits"), gradeEquivalent: str(fd, "grade"),
      }));
    }}>
      <label className="block space-y-1 text-sm">Result<select name="result" className={selectCls}>{["APPROVED", "REJECTED", "PARTIAL", "PARTIAL_CREDIT"].map((s) => <option key={s}>{s}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Credit units<Input name="creditUnits" type="number" min={0} /></label>
      <label className="block space-y-1 text-sm">Grade<Input name="grade" /></label>
      <label className="block space-y-1 text-sm">Notes<Input name="notes" /></label>
      <Button type="submit" size="sm" variant="outline">Assess</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function PanelDeliberationForm({ applicationId, panel }: { applicationId: string; panel: string[] }) {
  const { run, msg } = useCERun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Panel deliberation recorded", () => recordPanelDeliberation(applicationId, {
        deliberationDate: String(fd.get("date")),
        panelMemberIdsJson: panel.length ? panel : String(fd.get("panelIds") || "").split(",").map((s) => s.trim()).filter(Boolean),
        deliberationsNotes: String(fd.get("notes")), decision: String(fd.get("decision")),
        approvedCredits: Number(fd.get("approved") || 0), rejectedCredits: Number(fd.get("rejected") || 0), pendingCredits: Number(fd.get("pending") || 0),
        nextSteps: str(fd, "nextSteps"), minutesBlobUrl: String(fd.get("minutes")),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Record panel deliberation (minutes required)</p>
      <label className="block space-y-1 text-sm">Date<Input name="date" type="date" required /></label>
      <label className="block space-y-1 text-sm">Decision<select name="decision" className={selectCls}>{["APPROVE_FOR_ENROLLMENT", "APPROVE_WITH_CONDITIONS", "REJECT", "NEED_MORE_EVIDENCE", "DEFER"].map((s) => <option key={s}>{s}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Minutes URL<Input name="minutes" required /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" defaultChecked disabled /> Panel: {panel.length ? `${panel.length} appointed member(s)` : "enter IDs below"}</label>
      {!panel.length && <label className="block space-y-1 text-sm">Panel faculty IDs (comma-separated, min 3)<Input name="panelIds" /></label>}
      <label className="block space-y-1 text-sm">Approved credits<Input name="approved" type="number" min={0} defaultValue={0} /></label>
      <label className="block space-y-1 text-sm">Rejected credits<Input name="rejected" type="number" min={0} defaultValue={0} /></label>
      <label className="block space-y-1 text-sm">Pending credits<Input name="pending" type="number" min={0} defaultValue={0} /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Deliberation notes<textarea name="notes" required rows={3} className={selectCls} /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Next steps<Input name="nextSteps" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Record deliberation</Button></div>
    </form>
  );
}

export function DecisionForm({ applicationId }: { applicationId: string }) {
  const { run, msg } = useCERun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Decision recorded", () => recordETEEAPDecision(applicationId, {
        decision: String(fd.get("decision")),
        approvedCredits: Number(fd.get("approved") || 0), remainingCredits: Number(fd.get("remaining") || 0),
        remainingSubjectsJson: String(fd.get("remainingSubjects") || "").split("\n").filter(Boolean).map((line) => {
          const [code, units] = line.split("|").map((s) => s.trim());
          return { code: code || "", units: Number(units || 0) };
        }),
        conditions: str(fd, "conditions"), conditionsDeadline: str(fd, "deadline"),
        decisionNotes: String(fd.get("notes")),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Record ETEEAP decision (requires panel deliberation)</p>
      <label className="block space-y-1 text-sm">Decision<select name="decision" className={selectCls}>{["FULL_EQUIVALENCY", "PARTIAL_EQUIVALENCY", "REJECTED", "DEFERRED"].map((s) => <option key={s}>{s}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Approved credits<Input name="approved" type="number" min={0} defaultValue={0} /></label>
      <label className="block space-y-1 text-sm">Remaining credits<Input name="remaining" type="number" min={0} defaultValue={0} /></label>
      <label className="block space-y-1 text-sm">Conditions<Input name="conditions" /></label>
      <label className="block space-y-1 text-sm">Conditions deadline<Input name="deadline" type="date" /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Remaining subjects — Code | Units per line<textarea name="remainingSubjects" rows={3} className={selectCls} placeholder={"CS102 | 3"} /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Decision notes<textarea name="notes" required rows={3} className={selectCls} /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Record decision + generate letter</Button></div>
    </form>
  );
}

export function ConvertForm({ applicationId }: { applicationId: string }) {
  const { run, msg } = useCERun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Applicant converted to Student", () => convertETEEAPApplicantToStudent(applicationId, {
        lrn: String(fd.get("lrn")), gender: String(fd.get("gender")) as "MALE" | "FEMALE" | "OTHER",
        campusId: str(fd, "campusId"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Convert to Student (LRN required by Phase 2 helper)</p>
      <label className="block space-y-1 text-sm">LRN (12 digits)<Input name="lrn" required maxLength={12} /></label>
      <label className="block space-y-1 text-sm">Gender<select name="gender" className={selectCls}><option>MALE</option><option>FEMALE</option><option>OTHER</option></select></label>
      <label className="block space-y-1 text-sm">Campus ID (optional)<Input name="campusId" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Convert applicant</Button></div>
    </form>
  );
}

export function WithdrawButton({ applicationId }: { applicationId: string }) {
  const { run } = useCERun();
  return <Button size="sm" variant="outline" onClick={async () => { const r = window.prompt("Withdrawal reason"); if (r) await run("Application withdrawn", () => withdrawETEEAPApplication(applicationId, r)); }}>Withdraw application</Button>;
}
