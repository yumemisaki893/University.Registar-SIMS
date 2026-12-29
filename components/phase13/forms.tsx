"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  activatePlacement, approvePlacement, completePlacement, createCompanySupervisor, createHostCompany,
  createOjtProgram, finalizeFinalEvaluation, generateOjtCertificate, proposePlacement, recordSiteVisit, reviewDailyLog,
  scheduleSiteVisit, submitDailyLog, submitEvaluation, terminatePlacement, verifyHostCompany, withdrawPlacement,
} from "@/lib/ojt/actions";
import {
  approveThesisProposal, assignThesisAdviser, createGraduateProgram, createThesis, enrollGraduateStudent,
  grantResidencyExtension, markThesisCompleted, recordComprehensiveExamOutcome, recordDefenseOutcome,
  recordPublication, reviewThesisProposal, scheduleComprehensiveExam, scheduleDefense, submitForBinding,
  submitRevisedThesis, submitThesisProposal, acceptFinalThesis, updateThesis, verifyPublication,
} from "@/lib/grad/actions";
import { createCredentialDefinition, issueCredential, revokeCredential } from "@/lib/credentials/issuance";
import { createEmployerJobPosting, updateEmployerApplicationStatus, verifyEmployerAccount } from "@/lib/employer/actions";
import { createAlumniEvent, createAlumniChapter, createGivingCampaign, recordDonation, sendAcknowledgment, assignChapterCoordinator } from "@/lib/alumni/actions";
import { configureLmsIntegration, discoverCourses, exportGradesToLms, importAttendanceFromLms, importGradesFromLms, mapLmsCourse, syncEnrollments } from "@/lib/lms/actions";
import { acknowledgePredictiveAlert, dismissPredictiveAlert, requestAlertReview, reviewPredictiveRun, runPredictiveModel } from "@/lib/analytics/run";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";
type Res = { ok: boolean; error?: { message: string } };

export function useP13Run() {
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
export { readFile as readP13File };

// ── OJT ─────────────────────────────────────────────────────────────────────

export function OjtProgramForm({ programs }: { programs: string[] }) {
  const { run, msg } = useP13Run();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("OJT program created", () => createOjtProgram({
          code: String(fd.get("code")), name: String(fd.get("name")), program: String(fd.get("program")),
          requiredHours: Number(fd.get("requiredHours")), minUnitsCompleted: Number(fd.get("minUnits") || 0),
          minGwa: String(fd.get("minGwa") || "") || undefined,
          allowedYearLevelsJson: String(fd.get("years") || "4").split(",").map((s) => Number(s.trim())).filter(Boolean),
          academicYear: String(fd.get("academicYear")), semester: String(fd.get("semester")),
          courseCode: String(fd.get("courseCode")), courseUnits: Number(fd.get("courseUnits") || 6),
          startWindowStart: new Date(String(fd.get("startWindowStart"))).toISOString(),
          startWindowEnd: new Date(String(fd.get("startWindowEnd"))).toISOString(),
          endWindowStart: new Date(String(fd.get("endWindowStart"))).toISOString(),
          endWindowEnd: new Date(String(fd.get("endWindowEnd"))).toISOString(),
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">New OJT program</p>
      <label className="block space-y-1 text-sm">Code<Input name="code" required /></label>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Program<select name="program" required className={selectCls}>{programs.map((p) => <option key={p}>{p}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Required hours<Input name="requiredHours" type="number" min={1} required /></label>
      <label className="block space-y-1 text-sm">Min units completed<Input name="minUnits" type="number" min={0} defaultValue={0} /></label>
      <label className="block space-y-1 text-sm">Min GWA (optional)<Input name="minGwa" type="number" step="0.01" /></label>
      <label className="block space-y-1 text-sm">Allowed years (comma)<Input name="years" defaultValue="4" /></label>
      <label className="block space-y-1 text-sm">Academic year<Input name="academicYear" required placeholder="2026-2027" /></label>
      <label className="block space-y-1 text-sm">Semester<Input name="semester" required placeholder="SECOND" /></label>
      <label className="block space-y-1 text-sm">Course code<Input name="courseCode" required /></label>
      <label className="block space-y-1 text-sm">Course units<Input name="courseUnits" type="number" min={1} defaultValue={6} /></label>
      <label className="block space-y-1 text-sm">Start window from<Input name="startWindowStart" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">Start window to<Input name="startWindowEnd" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">End window from<Input name="endWindowStart" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">End window to<Input name="endWindowEnd" type="datetime-local" required /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create program</Button></div>
    </form>
  );
}

export function HostCompanyForm() {
  const { run, msg } = useP13Run();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Host company created", () => createHostCompany({
          name: String(fd.get("name")), industry: String(fd.get("industry")), address: String(fd.get("address")),
          city: String(fd.get("city")), province: String(fd.get("province")), region: String(fd.get("region")),
          contactPersonName: String(fd.get("contactPerson")), contactEmail: String(fd.get("contactEmail")),
          contactPhone: String(fd.get("contactPhone") || "") || undefined,
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">New host company</p>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Industry<Input name="industry" required /></label>
      <label className="block space-y-1 text-sm">Address<Input name="address" required /></label>
      <label className="block space-y-1 text-sm">City<Input name="city" required /></label>
      <label className="block space-y-1 text-sm">Province<Input name="province" required /></label>
      <label className="block space-y-1 text-sm">Region<Input name="region" required /></label>
      <label className="block space-y-1 text-sm">Contact person<Input name="contactPerson" required /></label>
      <label className="block space-y-1 text-sm">Contact email<Input name="contactEmail" type="email" required /></label>
      <label className="block space-y-1 text-sm">Phone<Input name="contactPhone" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create company</Button></div>
    </form>
  );
}

export function VerifyCompanyButton({ companyId }: { companyId: string }) {
  const { run } = useP13Run();
  return (
    <Button size="sm" onClick={async () => {
      const moa = window.prompt("MOA blob URL (required)");
      if (!moa?.trim()) return;
      await run("Company verified", () => verifyHostCompany(companyId, { moaBlobUrl: moa, moaSignedAt: new Date().toISOString() }));
    }}>Verify MOA</Button>
  );
}

export function SupervisorForm({ companies }: { companies: { id: string; label: string }[] }) {
  const { run, msg } = useP13Run();
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-md border p-3"
      action={async (fd: FormData) => {
        await run("Supervisor created", () => createCompanySupervisor({
          companyId: String(fd.get("companyId")), firstName: String(fd.get("firstName")), lastName: String(fd.get("lastName")),
          position: String(fd.get("position")), email: String(fd.get("email")),
          userId: String(fd.get("userId") || "") || undefined,
        }));
      }}
    >
      <label className="block space-y-1 text-sm">Company<select name="companyId" required className={selectCls}>{companies.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">First name<Input name="firstName" required /></label>
      <label className="block space-y-1 text-sm">Last name<Input name="lastName" required /></label>
      <label className="block space-y-1 text-sm">Position<Input name="position" required /></label>
      <label className="block space-y-1 text-sm">Email<Input name="email" type="email" required /></label>
      <label className="block space-y-1 text-sm">Portal user ID<Input name="userId" /></label>
      <Button type="submit" size="sm" variant="outline">Add supervisor</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function ProposePlacementForm({ programs, companies, supervisors, students, faculty }: {
  programs: { id: string; label: string }[];
  companies: { id: string; label: string }[];
  supervisors: { id: string; label: string }[];
  students: { id: string; label: string }[];
  faculty: { id: string; label: string }[];
}) {
  const { run, msg } = useP13Run();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Placement proposed", () => proposePlacement({
          ojtProgramId: String(fd.get("ojtProgramId")), studentId: String(fd.get("studentId")),
          companyId: String(fd.get("companyId")),
          supervisorId: String(fd.get("supervisorId") || "") || undefined,
          facultyAdviserId: String(fd.get("facultyAdviserId") || "") || undefined,
          expectedHours: Number(fd.get("expectedHours")), workMode: String(fd.get("workMode")),
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">Propose OJT placement</p>
      <label className="block space-y-1 text-sm">OJT program<select name="ojtProgramId" required className={selectCls}>{programs.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Student<select name="studentId" required className={selectCls}>{students.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Company<select name="companyId" required className={selectCls}>{companies.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Supervisor<select name="supervisorId" className={selectCls} defaultValue=""><option value="">— none —</option>{supervisors.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Faculty adviser<select name="facultyAdviserId" className={selectCls} defaultValue=""><option value="">— none —</option>{faculty.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Expected hours<Input name="expectedHours" type="number" min={1} required /></label>
      <label className="block space-y-1 text-sm">Work mode<select name="workMode" className={selectCls} defaultValue="ONSITE">{["ONSITE", "HYBRID", "REMOTE"].map((m) => <option key={m}>{m}</option>)}</select></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Propose placement</Button></div>
    </form>
  );
}

export function PlacementActions({ placementId, status }: { placementId: string; status: string }) {
  const { run, msg } = useP13Run();
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {status === "PROPOSED" && (
        <Button size="sm" onClick={async () => {
          const start = window.prompt("Start date (YYYY-MM-DD)", "2027-01-20");
          const end = window.prompt("End date (YYYY-MM-DD)", "2027-05-30");
          if (!start || !end) return;
          await run("Placement approved", () => approvePlacement(placementId, { startDate: new Date(start).toISOString(), endDate: new Date(end).toISOString() }));
        }}>Approve</Button>
      )}
      {status === "APPROVED" && (
        <Button size="sm" onClick={async () => {
          if (!window.confirm("Activate? Requires safety orientation, NDA, and insurance recorded.")) return;
          await run("Placement activated", () => activatePlacement(placementId, {
            safetyOrientationAt: new Date().toISOString(), ndaSignedAt: new Date().toISOString(), insuranceEnrolledAt: new Date().toISOString(),
          }));
        }}>Activate</Button>
      )}
      {status === "ACTIVE" && (
        <Button size="sm" onClick={async () => {
          const grade = window.prompt("Final grade");
          if (!grade?.trim()) return;
          await run("Placement completed", () => completePlacement(placementId, { finalGrade: grade }));
        }}>Complete placement</Button>
      )}
      {(status === "ACTIVE" || status === "COMPLETED") && (
        <Button size="sm" variant="outline" onClick={() => void run("Final evaluation finalized", () => finalizeFinalEvaluation(placementId))}>Finalize evaluation</Button>
      )}
      {status === "COMPLETED" && (
        <Button size="sm" variant="outline" onClick={() => void run("Certificate generated", () => generateOjtCertificate(placementId))}>Generate certificate</Button>
      )}
      {["PROPOSED", "APPROVED"].includes(status) && (
        <Button size="sm" variant="ghost" onClick={async () => {
          const reason = window.prompt("Withdrawal reason (required)");
          if (!reason?.trim()) return;
          await run("Withdrawn", () => withdrawPlacement(placementId, reason));
        }}>Withdraw</Button>
      )}
      {(status === "ACTIVE" || status === "APPROVED") && (
        <Button size="sm" variant="destructive" onClick={async () => {
          const reason = window.prompt("Termination reason (required)");
          if (!reason?.trim()) return;
          await run("Terminated", () => terminatePlacement(placementId, reason));
        }}>Terminate</Button>
      )}
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function DailyLogForm({ placementId }: { placementId: string }) {
  const { run, msg } = useP13Run();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Daily log submitted", () => submitDailyLog(placementId, {
          logDate: new Date(String(fd.get("logDate"))).toISOString(),
          timeIn: String(fd.get("timeIn") || "") ? new Date(String(fd.get("timeIn"))).toISOString() : undefined,
          timeOut: String(fd.get("timeOut") || "") ? new Date(String(fd.get("timeOut"))).toISOString() : undefined,
          hoursWorked: String(fd.get("hoursWorked") || "") || undefined,
          tasksAccomplished: String(fd.get("tasks")),
          skillsAppliedJson: String(fd.get("skills") || "").split(",").map((s) => s.trim()).filter(Boolean),
          challenges: String(fd.get("challenges") || "") || undefined,
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">Submit daily log</p>
      <label className="block space-y-1 text-sm">Date<Input name="logDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">Time in<Input name="timeIn" type="datetime-local" /></label>
      <label className="block space-y-1 text-sm">Time out<Input name="timeOut" type="datetime-local" /></label>
      <label className="block space-y-1 text-sm">Hours worked<Input name="hoursWorked" type="number" step="0.25" min={0} max={12} /></label>
      <label className="block space-y-1 text-sm">Skills (comma list)<Input name="skills" /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Tasks accomplished<Input name="tasks" required /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Challenges<Input name="challenges" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Submit log</Button></div>
    </form>
  );
}

export function DailyLogReviewButtons({ logId }: { logId: string }) {
  const { run } = useP13Run();
  return (
    <span className="inline-flex gap-1">
      <Button size="sm" variant="outline" onClick={() => void run("Supervisor reviewed", () => reviewDailyLog(logId, { status: "SUPERVISOR_REVIEWED" }))}>Supervisor ✓</Button>
      <Button size="sm" variant="outline" onClick={() => void run("Faculty reviewed", () => reviewDailyLog(logId, { status: "FACULTY_REVIEWED" }))}>Faculty ✓</Button>
      <Button size="sm" variant="destructive" onClick={async () => {
        const note = window.prompt("Rejection note") ?? "";
        await run("Log rejected", () => reviewDailyLog(logId, { status: "REJECTED", reviewNote: note }));
      }}>Reject</Button>
    </span>
  );
}

export function EvaluationForm({ placementId }: { placementId: string }) {
  const { run, msg } = useP13Run();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Evaluation submitted", () => submitEvaluation(placementId, {
          evaluatorType: String(fd.get("evaluatorType")), period: String(fd.get("period")),
          criteriaJson: [
            { criterion: "Technical skills", weight: 40, rating: Number(fd.get("technical") || 0) },
            { criterion: "Professionalism", weight: 30, rating: Number(fd.get("professionalism") || 0) },
            { criterion: "Communication", weight: 30, rating: Number(fd.get("communication") || 0) },
          ],
          strengths: String(fd.get("strengths") || "") || undefined,
          areasForImprovement: String(fd.get("improvement") || "") || undefined,
          recommendation: String(fd.get("recommendation") || "") || undefined,
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">Submit evaluation (weights auto-sum to 100)</p>
      <label className="block space-y-1 text-sm">Evaluator<select name="evaluatorType" className={selectCls} defaultValue="COMPANY_SUPERVISOR">{["COMPANY_SUPERVISOR", "FACULTY_ADVISER", "STUDENT_SELF"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Period<select name="period" className={selectCls} defaultValue="MIDTERM">{["MIDTERM", "FINAL"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Technical (0-100)<Input name="technical" type="number" min={0} max={100} required /></label>
      <label className="block space-y-1 text-sm">Professionalism<Input name="professionalism" type="number" min={0} max={100} required /></label>
      <label className="block space-y-1 text-sm">Communication<Input name="communication" type="number" min={0} max={100} required /></label>
      <label className="block space-y-1 text-sm">Strengths<Input name="strengths" /></label>
      <label className="block space-y-1 text-sm">Areas for improvement<Input name="improvement" /></label>
      <label className="block space-y-1 text-sm">Recommendation<Input name="recommendation" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm" variant="outline">Submit evaluation</Button></div>
    </form>
  );
}

export function SiteVisitForm({ placementId }: { placementId: string }) {
  const { run, msg } = useP13Run();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Site visit recorded", () => recordSiteVisit(placementId, {
          visitDate: new Date(String(fd.get("visitDate"))).toISOString(),
          visitType: String(fd.get("visitType")),
          observations: String(fd.get("observations")),
          concerns: String(fd.get("concerns") || "") || undefined,
          actionsRequired: String(fd.get("actions") || "") || undefined,
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">Record site visit</p>
      <label className="block space-y-1 text-sm">Date<Input name="visitDate" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">Type<select name="visitType" className={selectCls} defaultValue="REGULAR">{["REGULAR", "SPOT_CHECK", "FINAL_EVALUATION", "PROBLEM_RESOLUTION"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Observations<Input name="observations" required /></label>
      <label className="block space-y-1 text-sm">Concerns<Input name="concerns" /></label>
      <label className="block space-y-1 text-sm">Actions required<Input name="actions" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm" variant="outline">Record visit</Button></div>
    </form>
  );
}

export function ScheduleVisitButton({ placementId }: { placementId: string }) {
  const { run } = useP13Run();
  return (
    <Button size="sm" variant="outline" onClick={async () => {
      const when = window.prompt("Visit date/time (YYYY-MM-DDTHH:mm)");
      if (!when) return;
      await run("Visit scheduled", () => scheduleSiteVisit(placementId, { visitDate: new Date(when).toISOString() }));
    }}>Schedule visit</Button>
  );
}

// ── Graduate studies ────────────────────────────────────────────────────────

export function GraduateProgramForm() {
  const { run, msg } = useP13Run();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Graduate program created", () => createGraduateProgram({
          code: String(fd.get("code")), name: String(fd.get("name")), degreeType: String(fd.get("degreeType")),
          program: String(fd.get("program")), thesisRequired: fd.get("thesis") === "on",
          minUnitsCoursework: Number(fd.get("minUnits") || 24),
          publicationRequirement: String(fd.get("publication") || "") || undefined,
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">New graduate program</p>
      <label className="block space-y-1 text-sm">Code<Input name="code" required placeholder="MS-CS" /></label>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Degree type<select name="degreeType" className={selectCls} defaultValue="MASTER_OF_SCIENCE">{["MASTER_OF_ARTS", "MASTER_OF_SCIENCE", "MASTER_OF_ENGINEERING", "MASTER_OF_BUSINESS_ADMINISTRATION", "DOCTOR_OF_PHILOSOPHY", "DOCTOR_OF_EDUCATION", "DOCTOR_OF_BUSINESS_ADMINISTRATION", "PROFESSIONAL_DOCTORATE"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Department/program<Input name="program" required /></label>
      <label className="block space-y-1 text-sm">Min coursework units<Input name="minUnits" type="number" min={0} defaultValue={24} /></label>
      <label className="block space-y-1 text-sm">Publication requirement<Input name="publication" /></label>
      <label className="inline-flex items-center gap-1 text-sm"><input type="checkbox" name="thesis" defaultChecked /> Thesis required</label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create program</Button></div>
    </form>
  );
}

export function EnrollGraduateForm({ students, programs }: { students: { id: string; label: string }[]; programs: { id: string; label: string }[] }) {
  const { run, msg } = useP13Run();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Graduate student enrolled", () => enrollGraduateStudent({
          studentId: String(fd.get("studentId")), graduateProgramId: String(fd.get("graduateProgramId")),
          track: String(fd.get("track") || "") || undefined, major: String(fd.get("major") || "") || undefined,
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">Enroll graduate student</p>
      <label className="block space-y-1 text-sm">Student<select name="studentId" required className={selectCls}>{students.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Graduate program<select name="graduateProgramId" required className={selectCls}>{programs.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Track<Input name="track" placeholder="Thesis" /></label>
      <label className="block space-y-1 text-sm">Major<Input name="major" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Enroll</Button></div>
    </form>
  );
}

export function AssignAdviserButton({ graduateStudentId, faculty }: { graduateStudentId: string; faculty: { id: string; label: string }[] }) {
  const { run } = useP13Run();
  return (
    <span className="inline-flex items-center gap-1">
      <select id={`adv-${graduateStudentId}`} className={selectCls} aria-label="Assign adviser">
        {faculty.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
      </select>
      <Button size="sm" variant="outline" onClick={() => {
        const el = document.getElementById(`adv-${graduateStudentId}`) as HTMLSelectElement | null;
        if (el?.value) void run("Adviser assigned", () => assignThesisAdviser(graduateStudentId, el.value));
      }}>Assign adviser</Button>
    </span>
  );
}

export function ProposalForm({ graduateStudentId }: { graduateStudentId: string }) {
  const { run, msg } = useP13Run();
  return (
    <form
      className="grid gap-2 rounded-md border p-3"
      action={async (fd: FormData) => {
        await run("Proposal submitted", () => submitThesisProposal(graduateStudentId, {
          title: String(fd.get("title")), abstract: String(fd.get("abstract")),
          keywords: String(fd.get("keywords") || "").split(",").map((s) => s.trim()).filter(Boolean),
          researchArea: String(fd.get("researchArea") || "") || undefined,
          methodologySummary: String(fd.get("methodology") || "") || undefined,
          proposalBlobUrl: String(fd.get("proposalBlobUrl")),
        }));
      }}
    >
      <p className="font-semibold">Submit thesis proposal</p>
      <label className="block space-y-1 text-sm">Title<Input name="title" required minLength={10} /></label>
      <label className="block space-y-1 text-sm">Abstract<textarea name="abstract" required rows={4} minLength={100} className="w-full rounded-md border border-input bg-transparent px-2 py-1 text-sm" /></label>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="block space-y-1 text-sm">Keywords (comma)<Input name="keywords" /></label>
        <label className="block space-y-1 text-sm">Research area<Input name="researchArea" /></label>
        <label className="block space-y-1 text-sm">Proposal URL<Input name="proposalBlobUrl" required /></label>
      </div>
      <label className="block space-y-1 text-sm">Methodology summary<Input name="methodology" /></label>
      {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
      <div><Button type="submit" size="sm">Submit proposal</Button></div>
    </form>
  );
}

export function ProposalReviewButtons({ proposalId }: { proposalId: string }) {
  const { run } = useP13Run();
  return (
    <span className="inline-flex gap-1">
      <Button size="sm" variant="outline" onClick={() => void run("Under review", () => reviewThesisProposal(proposalId, { status: "UNDER_REVIEW" }))}>Start review</Button>
      <Button size="sm" variant="outline" onClick={async () => {
        const notes = window.prompt("Revision notes") ?? "";
        await run("Revisions requested", () => reviewThesisProposal(proposalId, { status: "REVISIONS_REQUESTED", reviewNotes: notes }));
      }}>Request revisions</Button>
      <Button size="sm" onClick={() => void run("Proposal approved", () => approveThesisProposal(proposalId, {}))}>Approve</Button>
    </span>
  );
}

export function DefenseScheduleForm({ graduateStudentId, thesisId, panel }: {
  graduateStudentId: string;
  thesisId?: string;
  panel: { id: string; label: string }[];
}) {
  const { run, msg } = useP13Run();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        const chairId = String(fd.get("chairId"));
        const memberIds = panel.filter((p) => p.id !== chairId && fd.get(`panel:${p.id}`) === "on").map((p) => p.id);
        await run("Defense scheduled", () => scheduleDefense(graduateStudentId, {
          defenseType: String(fd.get("defenseType")),
          scheduledAt: new Date(String(fd.get("scheduledAt"))).toISOString(),
          durationMinutes: Number(fd.get("duration") || 120),
          venue: String(fd.get("venue") || "") || undefined,
          mode: String(fd.get("mode")),
          thesisId,
          panelistsJson: [
            { facultyId: chairId, name: panel.find((p) => p.id === chairId)?.label ?? chairId, role: "PANEL_CHAIR" },
            ...memberIds.map((id) => ({ facultyId: id, name: panel.find((p) => p.id === id)?.label ?? id, role: "PANEL_MEMBER" })),
          ],
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">Schedule defense (≥3 panelists incl. chair)</p>
      <label className="block space-y-1 text-sm">Type<select name="defenseType" className={selectCls} defaultValue="FINAL_DEFENSE">{["PROPOSAL", "PRE_DEFENSE", "FINAL_DEFENSE", "COMPREHENSIVE_EXAM"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">When<Input name="scheduledAt" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">Duration (min)<Input name="duration" type="number" min={15} max={480} defaultValue={120} /></label>
      <label className="block space-y-1 text-sm">Venue<Input name="venue" /></label>
      <label className="block space-y-1 text-sm">Mode<select name="mode" className={selectCls} defaultValue="IN_PERSON">{["IN_PERSON", "VIDEO_CALL", "HYBRID"].map((m) => <option key={m}>{m}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Panel chair<select name="chairId" required className={selectCls}>{panel.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
      <fieldset className="sm:col-span-3">
        <legend className="text-sm font-medium">Panel members</legend>
        <div className="flex flex-wrap gap-3">
          {panel.map((p) => (
            <label key={p.id} className="inline-flex items-center gap-1 text-sm"><input type="checkbox" name={`panel:${p.id}`} /> {p.label}</label>
          ))}
        </div>
      </fieldset>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Schedule defense</Button></div>
    </form>
  );
}

export function DefenseOutcomeButtons({ defenseId }: { defenseId: string }) {
  const { run } = useP13Run();
  return (
    <span className="inline-flex flex-wrap gap-1">
      {["PASSED", "PASSED_WITH_REVISIONS", "FAILED", "DEFERRED"].map((o) => (
        <Button key={o} size="sm" variant="outline" onClick={() => void run(`Outcome: ${o}`, () => recordDefenseOutcome(defenseId, { outcome: o }))}>{o}</Button>
      ))}
    </span>
  );
}

export function ThesisActions({ thesisId, status }: { thesisId: string; status: string }) {
  const { run, msg } = useP13Run();
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Button size="sm" variant="outline" onClick={async () => {
        const url = window.prompt("Revised manuscript URL");
        if (!url?.trim()) return;
        await run("Revisions submitted", () => submitRevisedThesis(thesisId, { manuscriptBlobUrl: url }));
      }}>Submit revisions</Button>
      <Button size="sm" onClick={async () => {
        const grade = window.prompt("Final grade");
        if (!grade?.trim()) return;
        await run("Thesis accepted", () => acceptFinalThesis(thesisId, { finalGrade: grade }));
      }}>Accept thesis</Button>
      <Button size="sm" variant="outline" onClick={() => void run("Submitted for binding", () => submitForBinding(thesisId))}>Submit for binding</Button>
      <Button size="sm" variant="secondary" onClick={() => void run("Thesis completed", () => markThesisCompleted(thesisId))}>Mark completed</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function ThesisCopiesForm({ thesisId }: { thesisId: string }) {
  const { run, msg } = useP13Run();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      action={async (fd: FormData) => {
        await run("Copies recorded", () => updateThesis(thesisId, {
          boundCopiesSubmitted: Number(fd.get("bound") || 0),
          digitalCopiesSubmitted: Number(fd.get("digital") || 0),
          manuscriptBlobUrl: String(fd.get("manuscript") || "") || undefined,
        }));
      }}
    >
      <label className="block space-y-1 text-sm">Bound copies<Input name="bound" type="number" min={0} className="w-24" /></label>
      <label className="block space-y-1 text-sm">Digital copies<Input name="digital" type="number" min={0} className="w-24" /></label>
      <label className="block space-y-1 text-sm">Manuscript URL<Input name="manuscript" className="w-56" /></label>
      <Button type="submit" size="sm" variant="outline">Record copies</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function ThesisCreateForm({ graduateStudentId }: { graduateStudentId: string }) {
  const { run, msg } = useP13Run();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Thesis created", () => createThesis(graduateStudentId, {
          title: String(fd.get("title")),
          abstract: String(fd.get("abstract")),
          keywords: String(fd.get("keywords") || "").split(",").map((k) => k.trim()).filter(Boolean),
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">Create thesis record</p>
      <label className="block space-y-1 text-sm sm:col-span-2">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Keywords (comma-separated)<Input name="keywords" /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Abstract<textarea name="abstract" required rows={3} className={selectCls} /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create thesis</Button></div>
    </form>
  );
}

export function PublicationForm({ graduateStudentId }: { graduateStudentId: string }) {
  const { run, msg } = useP13Run();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Publication recorded", () => recordPublication(graduateStudentId, {
          title: String(fd.get("title")), venue: String(fd.get("venue")), venueType: String(fd.get("venueType")),
          doi: String(fd.get("doi") || "") || undefined,
          publicationDate: new Date(String(fd.get("publicationDate"))).toISOString(),
          authorsJson: [{ name: String(fd.get("author") || "Student") }],
          indexation: String(fd.get("indexation") || "") || undefined,
          proofBlobUrl: String(fd.get("proof") || "") || undefined,
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">Record publication</p>
      <label className="block space-y-1 text-sm">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Venue<Input name="venue" required /></label>
      <label className="block space-y-1 text-sm">Type<select name="venueType" className={selectCls} defaultValue="INTERNATIONAL_JOURNAL">{["INTERNATIONAL_JOURNAL", "NATIONAL_JOURNAL", "INTERNATIONAL_CONFERENCE", "NATIONAL_CONFERENCE", "BOOK_CHAPTER", "PATENT"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">DOI<Input name="doi" placeholder="10.xxxx/..." /></label>
      <label className="block space-y-1 text-sm">Date<Input name="publicationDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">First author<Input name="author" /></label>
      <label className="block space-y-1 text-sm">Indexation<Input name="indexation" placeholder="Scopus" /></label>
      <label className="block space-y-1 text-sm">Proof URL<Input name="proof" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm" variant="outline">Record publication</Button></div>
    </form>
  );
}

export function VerifyPublicationButton({ publicationId }: { publicationId: string }) {
  const { run } = useP13Run();
  return <Button size="sm" onClick={() => void run("Publication verified", () => verifyPublication(publicationId))}>Verify</Button>;
}

export function CompExamButtons({ graduateStudentId }: { graduateStudentId: string }) {
  const { run } = useP13Run();
  return (
    <span className="inline-flex gap-1">
      <Button size="sm" variant="outline" onClick={async () => {
        const when = window.prompt("Scheduled at (YYYY-MM-DDTHH:mm)");
        if (!when) return;
        await run("Comp exam scheduled", () => scheduleComprehensiveExam(graduateStudentId, { scheduledAt: new Date(when).toISOString() }));
      }}>Schedule comp exam</Button>
      <Button size="sm" onClick={() => void run("Marked PASSED", () => recordComprehensiveExamOutcome(graduateStudentId, { outcome: "PASSED" }))}>Record PASSED</Button>
      <Button size="sm" variant="destructive" onClick={() => void run("Marked FAILED", () => recordComprehensiveExamOutcome(graduateStudentId, { outcome: "FAILED" }))}>Record FAILED</Button>
    </span>
  );
}

export function ResidencyExtensionButton({ graduateStudentId }: { graduateStudentId: string }) {
  const { run } = useP13Run();
  return (
    <Button size="sm" variant="outline" onClick={async () => {
      const when = window.prompt("New residency expiry (YYYY-MM-DD)");
      const reason = window.prompt("Reason");
      if (!when || !reason?.trim()) return;
      await run("Residency extended", () => grantResidencyExtension(graduateStudentId, { newExpiry: new Date(when).toISOString(), reason }));
    }}>Grant extension</Button>
  );
}

// ── Credentials ─────────────────────────────────────────────────────────────

export function CredentialDefinitionForm() {
  const { run, msg } = useP13Run();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Definition created", () => createCredentialDefinition({
          code: String(fd.get("code")), name: String(fd.get("name")), description: String(fd.get("description")),
          credentialType: String(fd.get("credentialType")), issuerName: String(fd.get("issuerName") || "University Registrar"),
          criteriaJson: [{ criterion: String(fd.get("criterion")) }],
          validityMonths: String(fd.get("validityMonths") || "") || undefined,
          stackableIntoJson: String(fd.get("stacksInto") || "").split(",").map((s) => s.trim()).filter(Boolean),
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">New credential definition</p>
      <label className="block space-y-1 text-sm">Code<Input name="code" required placeholder="CERT-WEB-DEV-2026" /></label>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Type<select name="credentialType" className={selectCls} defaultValue="MICRO_CREDENTIAL">{["MICRO_CREDENTIAL", "DIGITAL_BADGE", "CERTIFICATE", "PROFESSIONAL_CERTIFICATION", "STACKABLE_CERTIFICATE"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Issuer name<Input name="issuerName" /></label>
      <label className="block space-y-1 text-sm">Criterion<Input name="criterion" required /></label>
      <label className="block space-y-1 text-sm">Stacks into (IDs, comma)<Input name="stacksInto" /></label>
      <label className="block space-y-1 text-sm">Validity months<Input name="validityMonths" type="number" min={1} /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Description<Input name="description" required /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create definition</Button></div>
    </form>
  );
}

export function IssueCredentialForm({ definitions, students }: { definitions: { id: string; label: string }[]; students: { id: string; label: string }[] }) {
  const { run, msg } = useP13Run();
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-md border p-3"
      action={async (fd: FormData) => {
        await run("Credential issued", () => issueCredential({
          studentId: String(fd.get("studentId")), credentialDefinitionId: String(fd.get("credentialDefinitionId")),
          evidenceJson: { note: String(fd.get("evidenceNote") || "") },
        }));
      }}
    >
      <label className="block space-y-1 text-sm">Definition<select name="credentialDefinitionId" required className={selectCls}>{definitions.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Student<select name="studentId" required className={selectCls}>{students.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Evidence note<Input name="evidenceNote" className="w-56" /></label>
      <Button type="submit" size="sm">Issue credential</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function RevokeCredentialButton({ credentialId }: { credentialId: string }) {
  const { run } = useP13Run();
  return (
    <Button size="sm" variant="destructive" onClick={async () => {
      const reason = window.prompt("Revocation reason (required)");
      if (!reason?.trim()) return;
      await run("Credential revoked", () => revokeCredential(credentialId, { reason }));
    }}>Revoke credential</Button>
  );
}

// ── Employer portal ─────────────────────────────────────────────────────────

export function EmployerPostingForm({ employerId }: { employerId?: string }) {
  const { run, msg } = useP13Run();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Posting created", () => createEmployerJobPosting({
          ...(employerId ? { employerId } : {}),
          title: String(fd.get("title")), description: String(fd.get("description")),
          location: String(fd.get("location") || "") || undefined,
          employmentType: String(fd.get("employmentType")),
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">New job posting (employer portal)</p>
      <label className="block space-y-1 text-sm">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Type<select name="employmentType" className={selectCls} defaultValue="FULL_TIME">{["FULL_TIME", "PART_TIME", "INTERNSHIP", "CONTRACT", "PROJECT_BASED", "VOLUNTEER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Location<Input name="location" /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Description<Input name="description" required /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create posting</Button></div>
    </form>
  );
}

export function EmployerStatusButtons({ applicationId }: { applicationId: string }) {
  const { run } = useP13Run();
  return (
    <span className="inline-flex items-center gap-1">
      <select id={`emp-${applicationId}`} className={selectCls} aria-label="Application status" defaultValue="SHORTLISTED">
        {["UNDER_REVIEW", "SHORTLISTED", "INTERVIEWED", "OFFERED", "HIRED", "REJECTED"].map((s) => <option key={s}>{s}</option>)}
      </select>
      <Button size="sm" variant="outline" onClick={() => {
        const el = document.getElementById(`emp-${applicationId}`) as HTMLSelectElement | null;
        if (el) void run("Status updated", () => updateEmployerApplicationStatus(applicationId, { status: el.value }));
      }}>Update</Button>
    </span>
  );
}

export function VerifyEmployerAccountButton({ accountId }: { accountId: string }) {
  const { run } = useP13Run();
  return <Button size="sm" onClick={() => void run("Account verified", () => verifyEmployerAccount(accountId))}>Verify account</Button>;
}

// ── Alumni ──────────────────────────────────────────────────────────────────

export function AlumniEventForm() {
  const { run, msg } = useP13Run();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Alumni event created", () => createAlumniEvent({
          title: String(fd.get("title")), eventType: String(fd.get("eventType")),
          eventDate: new Date(String(fd.get("eventDate"))).toISOString(),
          venue: String(fd.get("venue") || "") || undefined,
          capacity: String(fd.get("capacity") || "") || undefined,
          fee: String(fd.get("fee") || "") || undefined,
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">New alumni event</p>
      <label className="block space-y-1 text-sm">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Type<select name="eventType" className={selectCls} defaultValue="HOMECOMING">{["HOMECOMING", "REUNION", "CAREER_TALK", "NETWORKING", "GIVING_CAMPAIGN", "WEBINAR", "CHAPTER_MEETING", "AWARDS_NIGHT", "SPORTS_ALUMNI", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Date<Input name="eventDate" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">Venue<Input name="venue" /></label>
      <label className="block space-y-1 text-sm">Capacity<Input name="capacity" type="number" min={1} /></label>
      <label className="block space-y-1 text-sm">Fee ₱<Input name="fee" type="number" step="0.01" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create event</Button></div>
    </form>
  );
}

export function GivingCampaignForm() {
  const { run, msg } = useP13Run();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Campaign created", () => createGivingCampaign({
          code: String(fd.get("code")), name: String(fd.get("name")), goalAmount: Number(fd.get("goalAmount")),
          startDate: new Date(String(fd.get("startDate"))).toISOString(),
          purpose: String(fd.get("purpose")),
          beneficiaryProgram: String(fd.get("beneficiary") || "") || undefined,
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">New giving campaign</p>
      <label className="block space-y-1 text-sm">Code<Input name="code" required /></label>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Goal ₱<Input name="goalAmount" type="number" step="0.01" min={0.01} required /></label>
      <label className="block space-y-1 text-sm">Start date<Input name="startDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">Purpose<Input name="purpose" required /></label>
      <label className="block space-y-1 text-sm">Beneficiary program<Input name="beneficiary" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create campaign</Button></div>
    </form>
  );
}

export function DonationForm({ campaigns }: { campaigns: { id: string; label: string }[] }) {
  const { run, msg } = useP13Run();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Donation recorded", () => recordDonation({
          campaignId: String(fd.get("campaignId") || "") || undefined,
          donorName: String(fd.get("donorName")), donorEmail: String(fd.get("donorEmail") || "") || undefined,
          amount: Number(fd.get("amount")), paymentMethod: String(fd.get("paymentMethod")),
          paymentReference: String(fd.get("paymentReference") || "") || undefined,
          purpose: String(fd.get("purpose") || "") || undefined,
          isAnonymous: fd.get("anonymous") === "on",
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">Record donation (tax receipt auto-generated)</p>
      <label className="block space-y-1 text-sm">Campaign<select name="campaignId" className={selectCls} defaultValue=""><option value="">— general —</option>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Donor name<Input name="donorName" required /></label>
      <label className="block space-y-1 text-sm">Donor email<Input name="donorEmail" type="email" /></label>
      <label className="block space-y-1 text-sm">Amount ₱<Input name="amount" type="number" step="0.01" min={0.01} required /></label>
      <label className="block space-y-1 text-sm">Method<select name="paymentMethod" className={selectCls} defaultValue="CASH">{["CASH", "BANK_TRANSFER", "GCASH", "MAYA", "CHECK", "ONLINE_GATEWAY", "IN_KIND"].map((m) => <option key={m}>{m}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Reference<Input name="paymentReference" /></label>
      <label className="block space-y-1 text-sm">Purpose<Input name="purpose" /></label>
      <label className="inline-flex items-center gap-1 self-end text-sm"><input type="checkbox" name="anonymous" /> Anonymous</label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Record donation</Button></div>
    </form>
  );
}

export function SendAcknowledgmentButton({ donationId }: { donationId: string }) {
  const { run } = useP13Run();
  return <Button size="sm" variant="outline" onClick={() => void run("Acknowledgment sent", () => sendAcknowledgment(donationId))}>Send thank-you</Button>;
}

export function ChapterForm() {
  const { run, msg } = useP13Run();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Chapter created", () => createAlumniChapter({
          name: String(fd.get("name")), region: String(fd.get("region")),
          country: String(fd.get("country") || "Philippines"), city: String(fd.get("city") || "") || undefined,
          coordinatorAlumniId: String(fd.get("coordinatorId") || "") || undefined,
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">New alumni chapter</p>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Region<Input name="region" required /></label>
      <label className="block space-y-1 text-sm">Country<Input name="country" defaultValue="Philippines" /></label>
      <label className="block space-y-1 text-sm">City<Input name="city" /></label>
      <label className="block space-y-1 text-sm">Coordinator alumni ID<Input name="coordinatorId" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm" variant="outline">Create chapter</Button></div>
    </form>
  );
}

export function AssignCoordinatorButton({ chapterId, alumni }: { chapterId: string; alumni: { id: string; label: string }[] }) {
  const { run } = useP13Run();
  return (
    <span className="inline-flex items-center gap-1">
      <select id={`coord-${chapterId}`} className={selectCls} aria-label="Coordinator">
        {alumni.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
      </select>
      <Button size="sm" variant="outline" onClick={() => {
        const el = document.getElementById(`coord-${chapterId}`) as HTMLSelectElement | null;
        if (el?.value) void run("Coordinator assigned", () => assignChapterCoordinator(chapterId, el.value));
      }}>Assign coordinator</Button>
    </span>
  );
}

// ── LMS ─────────────────────────────────────────────────────────────────────

export function LmsConfigureForm() {
  const { run, msg } = useP13Run();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("LMS integration configured", () => configureLmsIntegration({
          provider: String(fd.get("provider")), name: String(fd.get("name")), baseUrl: String(fd.get("baseUrl")),
          apiKey: String(fd.get("apiKey")), apiSecret: String(fd.get("apiSecret") || "") || undefined,
          webhookSecret: String(fd.get("webhookSecret") || "") || undefined,
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">Configure LMS integration (credentials encrypted at rest)</p>
      <label className="block space-y-1 text-sm">Provider<select name="provider" className={selectCls} defaultValue="CANVAS">{["CANVAS", "MOODLE", "BLACKBOARD", "GOOGLE_CLASSROOM", "MICROSOFT_TEAMS_EDUCATION", "SCHOOLOGY", "OTHER"].map((p) => <option key={p}>{p}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Base URL<Input name="baseUrl" type="url" required /></label>
      <label className="block space-y-1 text-sm">API key<Input name="apiKey" type="password" required /></label>
      <label className="block space-y-1 text-sm">API secret<Input name="apiSecret" type="password" /></label>
      <label className="block space-y-1 text-sm">Webhook secret<Input name="webhookSecret" type="password" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Configure</Button></div>
    </form>
  );
}

export function LmsSyncButtons({ integrationId, sections }: { integrationId: string; sections: { id: string; label: string }[] }) {
  const { run, msg } = useP13Run();
  const [sectionId, setSectionId] = useState(sections[0]?.id ?? "");
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="block space-y-1 text-sm">Section
        <select value={sectionId} onChange={(e) => setSectionId(e.target.value)} className={selectCls}>
          {sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </label>
      <Button size="sm" variant="outline" onClick={() => void run("Courses discovered", () => discoverCourses(integrationId))}>Discover courses</Button>
      <Button size="sm" variant="outline" onClick={() => void run("Enrollment sync compared", () => syncEnrollments({ lmsIntegrationId: integrationId, sectionId }))}>Sync enrollments</Button>
      <Button size="sm" variant="outline" onClick={() => void run("Grades exported", () => exportGradesToLms({ lmsIntegrationId: integrationId, sectionId }))}>Export grades</Button>
      <Button size="sm" variant="outline" onClick={() => void run("Grades imported (pre-fill only)", () => importGradesFromLms({ lmsIntegrationId: integrationId, sectionId }))}>Import grades (pre-fill)</Button>
      <Button size="sm" variant="ghost" onClick={() => void run("Attendance imported", () => importAttendanceFromLms({ lmsIntegrationId: integrationId, sectionId, dateRange: { from: new Date(Date.now() - 30 * 86400000).toISOString(), to: new Date().toISOString() } }))}>Import attendance (30d)</Button>
      {msg && <span className="w-full text-xs text-muted-foreground">{msg}</span>}
    </div>
  );
}

export function LmsMapForm({ integrations, sections }: { integrations: { id: string; label: string }[]; sections: { id: string; label: string }[] }) {
  const { run, msg } = useP13Run();
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-md border p-3"
      action={async (fd: FormData) => {
        await run("Course mapped", () => mapLmsCourse({
          lmsIntegrationId: String(fd.get("lmsIntegrationId")), sectionId: String(fd.get("sectionId")),
          lmsCourseId: String(fd.get("lmsCourseId")), lmsCourseName: String(fd.get("lmsCourseName")),
        }));
      }}
    >
      <label className="block space-y-1 text-sm">Integration<select name="lmsIntegrationId" required className={selectCls}>{integrations.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Section<select name="sectionId" required className={selectCls}>{sections.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">LMS course ID<Input name="lmsCourseId" required /></label>
      <label className="block space-y-1 text-sm">LMS course name<Input name="lmsCourseName" required /></label>
      <Button type="submit" size="sm" variant="outline">Map course</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

// ── Analytics ───────────────────────────────────────────────────────────────

export function RunModelButton() {
  const { run, msg } = useP13Run();
  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" onClick={() => void run("Model run created (PENDING_REVIEW)", () => runPredictiveModel({ modelName: "attrition-risk-v1", cohortFilter: {} }))}>Run attrition-risk model</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function ReviewRunButtons({ runId }: { runId: string }) {
  const { run, msg } = useP13Run();
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Button size="sm" onClick={() => void run("Run approved — alerts created", () => reviewPredictiveRun(runId, { status: "APPROVED" }))}>Approve run</Button>
      <Button size="sm" variant="outline" onClick={async () => {
        const notes = window.prompt("Adjustment notes (required if fairness-flagged)");
        if (notes === null) return;
        await run("Run marked NEEDS_ADJUSTMENT", () => reviewPredictiveRun(runId, { status: "NEEDS_ADJUSTMENT", reviewNotes: notes || undefined }));
      }}>Flag for adjustment</Button>
      <Button size="sm" variant="ghost" onClick={() => void run("Run rejected", () => reviewPredictiveRun(runId, { status: "REJECTED" }))}>Reject run</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function AlertActions({ alertId }: { alertId: string }) {
  const { run } = useP13Run();
  return (
    <span className="inline-flex gap-1">
      <Button size="sm" variant="outline" onClick={() => void run("Acknowledged", () => acknowledgePredictiveAlert(alertId, {}))}>Acknowledge</Button>
      <Button size="sm" variant="ghost" onClick={async () => {
        const reason = window.prompt("Dismissal reason (required)");
        if (!reason?.trim()) return;
        await run("Dismissed", () => dismissPredictiveAlert(alertId, { reason }));
      }}>Dismiss</Button>
      <Button size="sm" variant="ghost" onClick={async () => {
        const reason = window.prompt("Review request reason");
        if (!reason?.trim()) return;
        await run("Review requested — downstream use blocked", () => requestAlertReview(alertId, reason));
      }}>Request review</Button>
    </span>
  );
}
