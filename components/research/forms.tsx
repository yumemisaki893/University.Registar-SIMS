"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createResearchCenter, deactivateResearchCenter } from "@/lib/research/centers";
import { createGrant, submitGrant, approveGrant, activateGrant, extendGrant, completeGrant, recordDisbursement, recordUtilization, approveUtilization, submitGrantReport, reviewGrantReport } from "@/lib/research/grants";
import { createProject, activateProject, completeProject, addProjectOutput, addCoResearcher } from "@/lib/research/projects";
import { upsertFacultyResearchProfile, linkOrcid, syncOrcidPublications, suggestReviewersAction } from "@/lib/research/faculty-profile";
import { submitEthicsApplication, screenApplication, assignReviewers, scheduleBoardMeeting, recordDecision, withdrawApplication, submitAmendment, reviewAmendment, submitContinuingReview, recordContinuingReviewDecision, reportAdverseEvent, recordBoardResponse, resolveAdverseEvent } from "@/lib/research/irb";
import { submitRepositoryItem, reviewRepositoryItem, publishRepositoryItem, withdrawRepositoryItem, recordCitation } from "@/lib/research/repository";
import { requestDoi } from "@/lib/research/doi";
import { createIPDisclosure, submitIPDisclosure, assignTTCReviewer, recordTTCReview, decideDisclosure, createIPApplication, recordFiling, recordGrant, recordRenewal, abandonApplication, createCommercialization, recordRevenue, distributeShares, terminateCommercialization } from "@/lib/research/ip";
import { createExtensionProgram, approveExtensionProgram, activateExtensionProgram, completeExtensionProgram, createExtensionActivity, completeExtensionActivity, cancelExtensionActivity } from "@/lib/extension/programs";
import { registerBeneficiary, anonymizeBeneficiary, recordActivityAttendance } from "@/lib/extension/beneficiaries";
import { submitImpactAssessment } from "@/lib/extension/impact";
import { submitDevelopmentGrant, approveDevelopmentGrant, completeDevelopmentGrant, submitPublicationIncentive, reviewPublicationIncentive, markPublicationIncentivePaid } from "@/lib/research/faculty-development";
import { createKnowledgeArticle, updateKnowledgeArticle, submitForReview, approveArticle, publishArticle, archiveArticle, markHelpful } from "@/lib/knowledge/articles";
import { createPolicyDocument, approvePolicy, amendPolicy, repealPolicy } from "@/lib/knowledge/policies";
import { createDocumentControlRecord, markObsolete, reviewDocument } from "@/lib/knowledge/policies";
import { generateCoeEvidencePack } from "@/lib/research/coe-pack";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";
type Res = { ok: boolean; error?: { message: string } };

export function useResRun() {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  async function run<T extends Res>(label: string, fn: () => Promise<T>): Promise<T | null> {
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
const lines = (v: string) => v.split("\n").map((s) => s.trim()).filter(Boolean);
const csvList = (v: string) => v.split(",").map((s) => s.trim()).filter(Boolean);

export function ResearchCenterForm({ departments, campuses, faculty }: { departments: Array<{ id: string; code: string }>; campuses: Array<{ id: string; code: string }>; faculty: Array<{ id: string; label: string }> }) {
  const { run, msg } = useResRun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Research center created", () => createResearchCenter({
        code: String(fd.get("code")), name: String(fd.get("name")), type: String(fd.get("type")),
        departmentId: str(fd, "departmentId"), campusId: String(fd.get("campusId")),
        directorId: str(fd, "directorId"),
        focusAreasJson: csvList(String(fd.get("focus") || "")),
        description: str(fd, "description"), establishedAt: str(fd, "establishedAt"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">New research center</p>
      <label className="block space-y-1 text-sm">Code<Input name="code" required /></label>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Type<select name="type" className={selectCls}>{["INSTITUTIONAL_CENTER", "OF_EXCELLENCE", "CENTER_OF_DEVELOPMENT", "RESEARCH_INSTITUTE", "LABORATORY", "INNOVATION_HUB", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Department<select name="departmentId" className={selectCls} defaultValue=""><option value="">—</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Campus<select name="campusId" className={selectCls} required>{campuses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Director<select name="directorId" className={selectCls} defaultValue=""><option value="">—</option>{faculty.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Focus areas (comma list)<Input name="focus" /></label>
      <label className="block space-y-1 text-sm">Established<Input name="establishedAt" type="date" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create center</Button></div>
    </form>
  );
}

export function DeactivateCenterButton({ id }: { id: string }) {
  const { run } = useResRun();
  return <Button size="sm" variant="outline" onClick={async () => { const r = window.prompt("Deactivation reason"); if (r) await run("Center deactivated", () => deactivateResearchCenter(id, r)); }}>Deactivate</Button>;
}

export function GrantForm({ agencies, faculty, centers }: { agencies: Array<{ id: string; code: string }>; faculty: Array<{ id: string; label: string }>; centers: Array<{ id: string; code: string }> }) {
  const { run, msg } = useResRun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Grant created", () => createGrant({
        agencyId: String(fd.get("agencyId")), grantNumber: String(fd.get("grantNumber")), title: String(fd.get("title")),
        program: str(fd, "program"), grantType: String(fd.get("grantType")),
        totalAmount: Number(fd.get("totalAmount")), currency: String(fd.get("currency") || "PHP"),
        startDate: String(fd.get("startDate")), endDate: String(fd.get("endDate")),
        leadCenterId: str(fd, "leadCenterId"), leadFacultyId: String(fd.get("leadFacultyId")),
        contractBlobUrl: str(fd, "contractBlobUrl"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">New research grant</p>
      <label className="block space-y-1 text-sm">Agency<select name="agencyId" className={selectCls} required>{agencies.map((a) => <option key={a.id} value={a.id}>{a.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Grant number<Input name="grantNumber" required /></label>
      <label className="block space-y-1 text-sm">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Type<select name="grantType" className={selectCls}>{["SEED_GRANT", "FULL_GRANT", "RESEARCH_AND_DEVELOPMENT", "EXTENSION_GRANT", "EQUIPMENT_GRANT", "FELLOWSHIP", "TRAVEL_GRANT", "PUBLICATION_GRANT", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Total amount<Input name="totalAmount" type="number" min={0.01} step="0.01" required /></label>
      <label className="block space-y-1 text-sm">Currency<Input name="currency" defaultValue="PHP" maxLength={3} /></label>
      <label className="block space-y-1 text-sm">Lead faculty<select name="leadFacultyId" className={selectCls} required>{faculty.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Lead center<select name="leadCenterId" className={selectCls} defaultValue=""><option value="">—</option>{centers.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Start<Input name="startDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">End<Input name="endDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">Program<Input name="program" /></label>
      <label className="block space-y-1 text-sm">Contract URL<Input name="contractBlobUrl" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create grant</Button></div>
    </form>
  );
}

export function GrantWorkflowButtons({ grantId, status }: { grantId: string; status: string }) {
  const { run, msg } = useResRun();
  return (
    <span className="inline-flex flex-wrap gap-1">
      {status === "PROPOSAL" && <Button size="sm" variant="outline" onClick={() => void run("Grant submitted", () => submitGrant(grantId))}>Submit</Button>}
      {(status === "PROPOSAL" || status === "SUBMITTED") && <Button size="sm" onClick={async () => { const c = window.prompt("Contract URL (optional)"); await run("Grant approved", () => approveGrant(grantId, { contractBlobUrl: c ?? undefined })); }}>Approve</Button>}
      {status === "APPROVED" && <Button size="sm" onClick={() => void run("Grant activated", () => activateGrant(grantId))}>Activate</Button>}
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function DisbursementForm({ grantId }: { grantId: string }) {
  const { run, msg } = useResRun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Disbursement recorded", () => recordDisbursement(grantId, {
        tranche: String(fd.get("tranche")), amount: Number(fd.get("amount")), receivedAt: String(fd.get("receivedAt")),
        referenceNumber: str(fd, "referenceNumber"),
      }));
    }}>
      <label className="block space-y-1 text-sm">Tranche<Input name="tranche" required /></label>
      <label className="block space-y-1 text-sm">Amount<Input name="amount" type="number" min={0.01} step="0.01" required /></label>
      <label className="block space-y-1 text-sm">Received<Input name="receivedAt" type="date" required /></label>
      <label className="block space-y-1 text-sm">Reference<Input name="referenceNumber" /></label>
      <Button type="submit" size="sm" variant="outline">Record disbursement</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function UtilizationForm({ grantId }: { grantId: string }) {
  const { run, msg } = useResRun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Utilization recorded", () => recordUtilization(grantId, {
        category: String(fd.get("category")), amount: Number(fd.get("amount")), description: String(fd.get("description")),
        incurredAt: String(fd.get("incurredAt")), receiptBlobUrl: str(fd, "receiptBlobUrl"),
        orNumber: str(fd, "orNumber"), dvNumber: str(fd, "dvNumber"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Record utilization (receipt required above PHP 5,000)</p>
      <label className="block space-y-1 text-sm">Category<select name="category" className={selectCls}>{["PERSONAL_SERVICES", "MOOE_CAPITAL_OUTLAY", "TRAVEL", "HONORARIA", "CONSULTANCY", "SUPPLIES", "EQUIPMENT", "COMMUNICATION", "PUBLICATION", "PATENTING", "TRAINING", "OTHER"].map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Amount<Input name="amount" type="number" min={0.01} step="0.01" required /></label>
      <label className="block space-y-1 text-sm">Incurred<Input name="incurredAt" type="date" required /></label>
      <label className="block space-y-1 text-sm">Receipt URL<Input name="receiptBlobUrl" /></label>
      <label className="block space-y-1 text-sm">OR #<Input name="orNumber" /></label>
      <label className="block space-y-1 text-sm">DV #<Input name="dvNumber" /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Description<Input name="description" required /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Record utilization</Button></div>
    </form>
  );
}

export function UtilizationReviewButtons({ id }: { id: string }) {
  const { run } = useResRun();
  return (
    <span className="inline-flex gap-1">
      <Button size="sm" onClick={() => void run("Utilization approved", () => approveUtilization(id, { approved: true }))}>Approve</Button>
      <Button size="sm" variant="outline" onClick={async () => { const r = window.prompt("Rejection reason"); if (r) await run("Utilization rejected", () => approveUtilization(id, { approved: false, rejectionReason: r })); }}>Reject</Button>
    </span>
  );
}

export function GrantReportForm({ grantId }: { grantId: string }) {
  const { run, msg } = useResRun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Grant report submitted", () => submitGrantReport(grantId, {
        reportType: String(fd.get("reportType")), periodStart: String(fd.get("periodStart")), periodEnd: String(fd.get("periodEnd")),
        dueDate: String(fd.get("dueDate")), reportBlobUrl: str(fd, "reportBlobUrl"),
      }));
    }}>
      <label className="block space-y-1 text-sm">Type<select name="reportType" className={selectCls}>{["PROGRESS", "TECHNICAL", "INTERIM", "FINAL", "FINANCIAL", "LIQUIDATION", "EQUIPMENT_INVENTORY", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Period start<Input name="periodStart" type="date" required /></label>
      <label className="block space-y-1 text-sm">Period end<Input name="periodEnd" type="date" required /></label>
      <label className="block space-y-1 text-sm">Due<Input name="dueDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">Report URL<Input name="reportBlobUrl" /></label>
      <Button type="submit" size="sm" variant="outline">Submit report</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function ProjectForm({ faculty, departments, campuses, centers }: { faculty: Array<{ id: string; label: string }>; departments: Array<{ id: string; code: string }>; campuses: Array<{ id: string; code: string }>; centers: Array<{ id: string; code: string }> }) {
  const { run, msg } = useResRun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Research project created", () => createProject({
        title: String(fd.get("title")), abstract: String(fd.get("abstract")),
        keywordsJson: csvList(String(fd.get("keywords") || "")),
        researchArea: String(fd.get("researchArea")), projectType: String(fd.get("projectType")),
        centerId: str(fd, "centerId"), leadFacultyId: String(fd.get("leadFacultyId")),
        departmentId: String(fd.get("departmentId")), campusId: String(fd.get("campusId")),
        startDate: str(fd, "startDate"), endDate: str(fd, "endDate"),
        ethicsRequired: fd.get("ethicsRequired") === "on",
        expectedOutputsJson: lines(String(fd.get("expectedOutputs") || "")).map((l) => ({ type: "PUBLICATION", description: l, quantity: 1 })),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">New research project</p>
      <label className="block space-y-1 text-sm sm:col-span-2">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Research area<Input name="researchArea" required /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Abstract (min 100 chars)<textarea name="abstract" required rows={3} className={selectCls} /></label>
      <label className="block space-y-1 text-sm">Keywords (3–10, comma list)<Input name="keywords" required /></label>
      <label className="block space-y-1 text-sm">Type<select name="projectType" className={selectCls}>{["BASIC_APPLIED", "DEVELOPMENT", "ACTION_RESEARCH", "EXTENSION_RESEARCH", "CONTRACT_RESEARCH", "COLLABORATIVE", "INTERNATIONAL", "CAPSTONE", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Lead faculty<select name="leadFacultyId" className={selectCls} required>{faculty.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Department<select name="departmentId" className={selectCls} required>{departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Campus<select name="campusId" className={selectCls} required>{campuses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Center<select name="centerId" className={selectCls} defaultValue=""><option value="">—</option>{centers.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Start<Input name="startDate" type="date" /></label>
      <label className="block space-y-1 text-sm">End<Input name="endDate" type="date" /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="ethicsRequired" /> Ethics approval required</label>
      <label className="block space-y-1 text-sm sm:col-span-2">Expected outputs (one per line)<textarea name="expectedOutputs" rows={2} className={selectCls} /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create project</Button></div>
    </form>
  );
}

export function ProjectWorkflowButtons({ projectId, status }: { projectId: string; status: string }) {
  const { run, msg } = useResRun();
  return (
    <span className="inline-flex flex-wrap gap-1">
      {(status === "PROPOSAL" || status === "APPROVED") && <Button size="sm" onClick={() => void run("Project activated", () => activateProject(projectId))}>Activate</Button>}
      {status === "ACTIVE" && <Button size="sm" variant="outline" onClick={async () => { const r = window.prompt("Reason if outputs incomplete (optional)"); await run("Project completed", () => completeProject(projectId, { reason: r ?? undefined })); }}>Complete</Button>}
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function ProjectOutputForm({ projectId }: { projectId: string }) {
  const { run, msg } = useResRun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Output added", () => addProjectOutput(projectId, {
        outputType: String(fd.get("outputType")), title: String(fd.get("title")),
        description: str(fd, "description"), date: str(fd, "date"), externalUrl: str(fd, "externalUrl"),
        createRepositoryDraft: fd.get("createRepo") === "on",
      }));
    }}>
      <label className="block space-y-1 text-sm">Type<select name="outputType" className={selectCls}>{["PUBLICATION", "PRESENTATION", "PATENT", "UTILITY_MODEL", "INDUSTRIAL_DESIGN", "COPYRIGHT", "TRADEMARK", "POLICY_BRIEF", "TRAINING_MODULE", "PROTOTYPE", "SOFTWARE_DEPLOYMENT", "DATASET", "TECHNICAL_REPORT", "EXTENSION_OUTPUT", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Date<Input name="date" type="date" /></label>
      <label className="block space-y-1 text-sm">External URL<Input name="externalUrl" type="url" /></label>
      <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="createRepo" /> Also create repository draft (publications)</label>
      <Button type="submit" size="sm" variant="outline">Add output</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function CoResearcherForm({ projectId, faculty }: { projectId: string; faculty: Array<{ id: string; label: string }> }) {
  const { run, msg } = useResRun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Co-researcher added", () => addCoResearcher(projectId, String(fd.get("facultyId"))));
    }}>
      <label className="block space-y-1 text-sm">Faculty (research-flagged)<select name="facultyId" className={selectCls} required>{faculty.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
      <Button type="submit" size="sm" variant="outline">Add co-researcher</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function FacultyProfileForm({ facultyId }: { facultyId: string }) {
  const { run, msg } = useResRun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Research profile saved", () => upsertFacultyResearchProfile(facultyId, {
        orcidId: str(fd, "orcidId"), googleScholarId: str(fd, "googleScholarId"), scopusId: str(fd, "scopusId"),
        expertiseJson: csvList(String(fd.get("expertise") || "")),
        methodsJson: csvList(String(fd.get("methods") || "")),
        geographicFocusJson: csvList(String(fd.get("geo") || "")),
        isAvailableForCollaboration: fd.get("collab") === "on",
        isAvailableAsAdviser: fd.get("adviser") === "on",
        isAvailableAsPanelist: fd.get("panelist") === "on",
        maxConcurrentProjects: Number(fd.get("maxProjects") || 5),
        notes: str(fd, "notes"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Research profile</p>
      <label className="block space-y-1 text-sm">ORCID iD<Input name="orcidId" placeholder="0000-0002-1825-0097" /></label>
      <label className="block space-y-1 text-sm">Google Scholar ID<Input name="googleScholarId" /></label>
      <label className="block space-y-1 text-sm">Scopus ID<Input name="scopusId" /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Expertise (comma list, required)<Input name="expertise" required /></label>
      <label className="block space-y-1 text-sm">Methods<Input name="methods" /></label>
      <label className="block space-y-1 text-sm">Geographic focus<Input name="geo" /></label>
      <label className="block space-y-1 text-sm">Max concurrent projects<Input name="maxProjects" type="number" min={0} defaultValue={5} /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="collab" defaultChecked /> Available for collaboration</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="adviser" defaultChecked /> Available as adviser</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="panelist" defaultChecked /> Available as panelist</label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Save profile</Button></div>
    </form>
  );
}

export function LinkOrcidForm({ facultyId }: { facultyId: string }) {
  const { run, msg } = useResRun();
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" onClick={() => { window.location.href = `/api/orcid/authorize?facultyId=${facultyId}`; }}>Connect ORCID via OAuth</Button>
      <form className="flex items-center gap-2" action={async (fd) => {
        await run("ORCID linked", () => linkOrcid(facultyId, String(fd.get("orcidId"))));
      }}>
        <Input name="orcidId" placeholder="0000-0002-1825-0097" required />
        <Button type="submit" size="sm" variant="outline">Link manually</Button>
      </form>
      <Button size="sm" variant="ghost" onClick={() => void run("ORCID sync started", () => syncOrcidPublications(facultyId))}>Sync ORCID works</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function SuggestReviewersButton({ projectId }: { projectId: string }) {
  const { run, msg, setMsg } = useResRun();
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" onClick={async () => {
        await run("Reviewers suggested", async () => {
          const r = await suggestReviewersAction(projectId, 5);
          if (r.ok) setMsg(r.data.suggestions.map((s) => `${s.name} (${s.score})`).join(" · ") || "No candidates scored.");
          return r;
        });
      }}>Suggest reviewers</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
