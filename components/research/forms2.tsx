"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { submitEthicsApplication, screenApplication, assignReviewers, scheduleBoardMeeting, recordDecision, withdrawApplication, submitAmendment, reviewAmendment, submitContinuingReview, recordContinuingReviewDecision, reportAdverseEvent, recordBoardResponse, resolveAdverseEvent } from "@/lib/research/irb";
import { submitRepositoryItem, reviewRepositoryItem, publishRepositoryItem, withdrawRepositoryItem, updateRepositoryMetadata, recordCitation } from "@/lib/research/repository";
import { requestDoi } from "@/lib/research/doi";
import { createIPDisclosure, submitIPDisclosure, assignTTCReviewer, recordTTCReview, decideDisclosure, createIPApplication, recordFiling, recordGrant, recordRenewal, abandonApplication, createCommercialization, recordRevenue, distributeShares, terminateCommercialization } from "@/lib/research/ip";
import { createExtensionProgram, approveExtensionProgram, activateExtensionProgram, completeExtensionProgram, terminateExtensionProgram, createExtensionActivity, completeExtensionActivity, cancelExtensionActivity } from "@/lib/extension/programs";
import { registerBeneficiary, anonymizeBeneficiary, bulkImportBeneficiaries, recordActivityAttendance } from "@/lib/extension/beneficiaries";
import { submitImpactAssessment } from "@/lib/extension/impact";
import { submitDevelopmentGrant, approveDevelopmentGrant, completeDevelopmentGrant, submitPublicationIncentive, reviewPublicationIncentive, markPublicationIncentivePaid } from "@/lib/research/faculty-development";
import { createKnowledgeArticle, submitForReview, approveArticle, publishArticle, archiveArticle, markHelpful } from "@/lib/knowledge/articles";
import { createPolicyDocument, approvePolicy, amendPolicy, repealPolicy } from "@/lib/knowledge/policies";
import { createDocumentControlRecord, markObsolete, reviewDocument } from "@/lib/knowledge/policies";
import { generateCoeEvidencePack } from "@/lib/research/coe-pack";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";
type Res = { ok: boolean; error?: { message: string } };

export function useRun2() {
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

// ── IRB ──────────────────────────────────────────────────────────────────────
export function EthicsApplicationForm({ projects }: { projects: Array<{ id: string; label: string }> }) {
  const { run, msg } = useRun2();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("IRB application submitted", () => submitEthicsApplication({
        title: String(fd.get("title")), projectId: str(fd, "projectId"),
        submittedByType: String(fd.get("submittedByType")),
        submissionBlobUrl: String(fd.get("submissionBlobUrl")),
        consentFormBlobUrl: str(fd, "consentFormBlobUrl"),
        participantCount: num(fd, "participantCount"),
        populationJson: csvList(String(fd.get("population") || "GENERAL")),
        riskLevel: String(fd.get("riskLevel")), reviewType: String(fd.get("reviewType")),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Submit ethics application</p>
      <label className="block space-y-1 text-sm sm:col-span-2">Protocol title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Applicant type<select name="submittedByType" className={selectCls}>{["FACULTY", "STUDENT", "GRADUATE_STUDENT", "EXTERNAL"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Linked project<select name="projectId" className={selectCls} defaultValue=""><option value="">— none —</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Participants (0 = none)<Input name="participantCount" type="number" min={0} /></label>
      <label className="block space-y-1 text-sm">Population (comma list)<Input name="population" defaultValue="GENERAL" /></label>
      <label className="block space-y-1 text-sm">Risk level<select name="riskLevel" className={selectCls}>{["MINIMAL", "LOW", "MODERATE", "HIGH"].map((r) => <option key={r}>{r}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Review type<select name="reviewType" className={selectCls}>{["EXEMPT", "EXPEDITED", "FULL_BOARD"].map((r) => <option key={r}>{r}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Protocol document URL<Input name="submissionBlobUrl" required /></label>
      <label className="block space-y-1 text-sm">Consent form URL (required with participants)<Input name="consentFormBlobUrl" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Submit application</Button></div>
    </form>
  );
}

export function IrbScreenButtons({ applicationId }: { applicationId: string }) {
  const { run, msg } = useRun2();
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Button size="sm" onClick={() => void run("Screened for full review", () => screenApplication(applicationId, { assignForFullReview: true }))}>Screen → review</Button>
      <Button size="sm" variant="outline" onClick={async () => { const n = window.prompt("Screening notes"); await run("Screening deferred", () => screenApplication(applicationId, { assignForFullReview: false, screeningNotes: n ?? undefined })); }}>Defer at screening</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function AssignReviewersForm({ applicationId, reviewers }: { applicationId: string; reviewers: Array<{ id: string; label: string }> }) {
  const { run, msg } = useRun2();
  return (
    <form className="space-y-2 rounded-md border p-3" action={async (fd) => {
      const ids = reviewers.map((r) => r.id).filter((id) => fd.get(`rev-${id}`) === "on");
      await run("Reviewers assigned", () => assignReviewers(applicationId, ids));
    }}>
      <p className="font-semibold">Assign reviewers (IRB members only)</p>
      <div className="flex flex-wrap gap-3">
        {reviewers.map((r) => (
          <label key={r.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name={`rev-${r.id}`} /> {r.label}</label>
        ))}
      </div>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
      <div><Button type="submit" size="sm">Assign</Button></div>
    </form>
  );
}

export function IrbMeetingForm({ applicationId }: { applicationId: string }) {
  const { run, msg } = useRun2();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Board meeting scheduled", () => scheduleBoardMeeting(applicationId, { meetingScheduledAt: String(fd.get("at")), meetingNotes: str(fd, "notes") }));
    }}>
      <label className="block space-y-1 text-sm">Meeting at<Input name="at" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">Notes<Input name="notes" /></label>
      <Button type="submit" size="sm" variant="outline">Schedule meeting</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function IrbDecisionForm({ applicationId }: { applicationId: string }) {
  const { run, msg } = useRun2();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("IRB decision recorded", () => recordDecision(applicationId, {
        decision: String(fd.get("decision")), conditions: str(fd, "conditions"),
        approvalValidUntil: str(fd, "validUntil"), annualReviewDueAt: str(fd, "annualReviewDue"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Record decision (conditions required except APPROVE/WITHDRAW)</p>
      <label className="block space-y-1 text-sm">Decision<select name="decision" className={selectCls}>{["APPROVE", "APPROVE_WITH_CONDITIONS", "DEFER", "REJECT", "SUSPEND", "TERMINATE"].map((d) => <option key={d}>{d}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Approval valid until<Input name="validUntil" type="date" /></label>
      <label className="block space-y-1 text-sm">Annual review due<Input name="annualReviewDue" type="date" /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Conditions / reason<textarea name="conditions" rows={2} className={selectCls} /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Record decision</Button></div>
    </form>
  );
}

export function AmendmentForm({ applicationId }: { applicationId: string }) {
  const { run, msg } = useRun2();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Amendment submitted", () => submitAmendment(applicationId, {
        description: String(fd.get("description")), changeType: String(fd.get("changeType")),
        justification: String(fd.get("justification")), amendedDocBlobUrl: String(fd.get("amendedDocBlobUrl")),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Submit amendment (approved applications only)</p>
      <label className="block space-y-1 text-sm">Change type<select name="changeType" className={selectCls}>{["PROTOCOL_CHANGE", "CONSENT_CHANGE", "PERSONNEL_CHANGE", "SITE_CHANGE", "FUNDING_CHANGE", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Amended doc URL<Input name="amendedDocBlobUrl" required /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Description<Input name="description" required /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Justification<Input name="justification" required /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Submit amendment</Button></div>
    </form>
  );
}

export function AmendmentReviewButtons({ amendmentId }: { amendmentId: string }) {
  const { run } = useRun2();
  return (
    <span className="inline-flex gap-1">
      <Button size="sm" onClick={() => void run("Amendment approved", () => reviewAmendment(amendmentId, { decision: "APPROVE" }))}>Approve</Button>
      <Button size="sm" variant="outline" onClick={() => void run("Amendment deferred", () => reviewAmendment(amendmentId, { decision: "DEFER" }))}>Defer</Button>
    </span>
  );
}

export function ContinuingReviewForm({ applicationId }: { applicationId: string }) {
  const { run, msg } = useRun2();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Continuing review submitted", () => submitContinuingReview(applicationId, {
        submittedDocBlobUrl: str(fd, "docUrl"),
        participantProgressUpdate: str(fd, "update"),
        adverseEventCount: Number(fd.get("adverse") || 0),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Submit continuing review</p>
      <label className="block space-y-1 text-sm">Document URL<Input name="docUrl" /></label>
      <label className="block space-y-1 text-sm">Adverse events since last review<Input name="adverse" type="number" min={0} defaultValue={0} /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Participant progress update<Input name="update" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Submit continuing review</Button></div>
    </form>
  );
}

export function ContinuingDecisionButtons({ reviewId }: { reviewId: string }) {
  const { run } = useRun2();
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Button size="sm" onClick={() => void run("Continuing review approved", () => recordContinuingReviewDecision(reviewId, { decision: "APPROVE", nextReviewDueAt: new Date(Date.now() + 365 * 86400000).toISOString() }))}>Approve +1y</Button>
      <Button size="sm" variant="outline" onClick={() => void run("Continuing review deferred", () => recordContinuingReviewDecision(reviewId, { decision: "DEFER" }))}>Defer</Button>
    </span>
  );
}

export function AdverseEventForm({ applicationId }: { applicationId: string }) {
  const { run, msg } = useRun2();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Adverse event reported", () => reportAdverseEvent(applicationId, {
        occurredAt: String(fd.get("occurredAt")), severity: String(fd.get("severity")), relationship: String(fd.get("relationship")),
        description: String(fd.get("description")), actionTaken: str(fd, "actionTaken"), participantImpact: str(fd, "participantImpact"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Report adverse event</p>
      <label className="block space-y-1 text-sm">Occurred at<Input name="occurredAt" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">Severity<select name="severity" className={selectCls}>{["MILD", "MODERATE", "SEVERE", "LIFE_THREATENING", "DEATH"].map((s) => <option key={s}>{s}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Relationship<select name="relationship" className={selectCls}>{["UNRELATED", "POSSIBLE", "PROBABLE", "DEFINITE"].map((s) => <option key={s}>{s}</option>)}</select></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Description<textarea name="description" required rows={2} className={selectCls} /></label>
      <label className="block space-y-1 text-sm">Action taken<Input name="actionTaken" /></label>
      <label className="block space-y-1 text-sm">Participant impact<Input name="participantImpact" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Report event</Button></div>
    </form>
  );
}

export function AdverseEventActions({ eventId }: { eventId: string }) {
  const { run, msg } = useRun2();
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" onClick={async () => { const r = window.prompt("Board response"); if (r) await run("Board response recorded", () => recordBoardResponse(eventId, { boardResponse: r })); }}>Record board response</Button>
      <Button size="sm" onClick={async () => { const r = window.prompt("Resolution notes"); if (r) await run("Event resolved", () => resolveAdverseEvent(eventId, { resolutionNotes: r })); }}>Resolve</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function WithdrawIrbButton({ applicationId }: { applicationId: string }) {
  const { run } = useRun2();
  return <Button size="sm" variant="outline" onClick={async () => { const r = window.prompt("Withdrawal reason"); if (r) await run("Application withdrawn", () => withdrawApplication(applicationId, r)); }}>Withdraw</Button>;
}

// ── Repository ───────────────────────────────────────────────────────────────
export function RepositorySubmitForm({ projects }: { projects: Array<{ id: string; label: string }> }) {
  const { run, msg } = useRun2();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Repository item submitted", () => submitRepositoryItem({
        itemType: String(fd.get("itemType")), title: String(fd.get("title")), abstract: str(fd, "abstract"),
        keywordsJson: csvList(String(fd.get("keywords") || "")),
        authorsJson: lines(String(fd.get("authors") || "")).map((name, i) => ({ name, order: i + 1 })),
        publisher: str(fd, "publisher"), publicationDate: String(fd.get("publicationDate")),
        journalName: str(fd, "journalName"),
        licenseJson: str(fd, "licenseSpdx") ? { spdx: String(fd.get("licenseSpdx")), url: str(fd, "licenseUrl") } : undefined,
        resourceType: str(fd, "resourceType"),
        fileBlobUrl: String(fd.get("fileBlobUrl")), fileFormat: String(fd.get("fileFormat") || "PDF"),
        fileSizeBytes: Number(fd.get("fileSizeBytes") || 0),
        accessType: String(fd.get("accessType")), embargoUntil: str(fd, "embargoUntil"),
        projectId: str(fd, "projectId"), degreeType: str(fd, "degreeType"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Submit to repository</p>
      <label className="block space-y-1 text-sm sm:col-span-2">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Item type<select name="itemType" className={selectCls}>{["ARTICLE_PREPRINT", "ARTICLE_POSTPRINT", "CONFERENCE_PAPER", "THESIS", "DISSERTATION", "TECHNICAL_REPORT", "DATASET", "SOFTWARE", "MULTIMEDIA", "BOOK", "BOOK_CHAPTER", "PATENT", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Abstract<textarea name="abstract" rows={3} className={selectCls} /></label>
      <label className="block space-y-1 text-sm">Authors (one per line, order = line order)<textarea name="authors" required rows={2} className={selectCls} /></label>
      <label className="block space-y-1 text-sm">Keywords (comma list)<Input name="keywords" /></label>
      <label className="block space-y-1 text-sm">Publication date<Input name="publicationDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">Publisher / journal<Input name="publisher" /></label>
      <label className="block space-y-1 text-sm">Journal name<Input name="journalName" /></label>
      <label className="block space-y-1 text-sm">SPDX license<Input name="licenseSpdx" placeholder="CC-BY-4.0" /></label>
      <label className="block space-y-1 text-sm">License URL<Input name="licenseUrl" type="url" /></label>
      <label className="block space-y-1 text-sm">Access type<select name="accessType" className={selectCls}>{["OPEN_ACCESS", "RESTRICTED", "EMBARGOED", "CLOSED_ACCESS"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Embargo until<Input name="embargoUntil" type="date" /></label>
      <label className="block space-y-1 text-sm">Primary file URL<Input name="fileBlobUrl" required /></label>
      <label className="block space-y-1 text-sm">File format<Input name="fileFormat" defaultValue="PDF" /></label>
      <label className="block space-y-1 text-sm">File size (bytes)<Input name="fileSizeBytes" type="number" min={0} defaultValue={0} /></label>
      <label className="block space-y-1 text-sm">Linked project<select name="projectId" className={selectCls} defaultValue=""><option value="">—</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Degree type<Input name="degreeType" placeholder="MS / PhD" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Submit item</Button></div>
    </form>
  );
}

export function RepositoryReviewButtons({ itemId, status }: { itemId: string; status: string }) {
  const { run, msg } = useRun2();
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Button size="sm" variant="outline" onClick={() => void run("Moved to under review", () => reviewRepositoryItem(itemId, { status: "UNDER_REVIEW" }))}>Under review</Button>
      <Button size="sm" onClick={() => void run("Approved", () => reviewRepositoryItem(itemId, { status: "APPROVED" }))}>Approve</Button>
      <Button size="sm" variant="outline" onClick={() => void run("Rejected", () => reviewRepositoryItem(itemId, { status: "REJECTED" }))}>Reject</Button>
      {(status === "APPROVED" || status === "PENDING_REVIEW") && <Button size="sm" onClick={() => void run("Published", () => publishRepositoryItem(itemId))}>Publish</Button>}
      {status !== "WITHDRAWN" && <Button size="sm" variant="destructive" onClick={async () => { const r = window.prompt("Withdrawal reason"); if (r) await run("Withdrawn", () => withdrawRepositoryItem(itemId, r)); }}>Withdraw</Button>}
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function DoiButtons({ itemId }: { itemId: string }) {
  const { run, msg } = useRun2();
  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" variant="outline" onClick={() => void run("DOI requested", () => requestDoi(itemId))}>Request DOI (DataCite)</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function CitationForm({ itemId }: { itemId: string }) {
  const { run, msg } = useRun2();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Citation recorded", () => recordCitation(itemId, { source: String(fd.get("source")), count: Number(fd.get("count") || 1) }));
    }}>
      <label className="block space-y-1 text-sm">Source<Input name="source" required placeholder="OpenAlex / Crossref / manual" /></label>
      <label className="block space-y-1 text-sm">Count<Input name="count" type="number" min={1} defaultValue={1} /></label>
      <Button type="submit" size="sm" variant="outline">Record citations</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

// ── IP ───────────────────────────────────────────────────────────────────────
export function IpDisclosureForm({ projects }: { projects: Array<{ id: string; label: string }> }) {
  const { run, msg } = useRun2();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("IP disclosure created (DRAFT)", () => createIPDisclosure({
        title: String(fd.get("title")), description: String(fd.get("description")), ipType: String(fd.get("ipType")),
        inventorsJson: lines(String(fd.get("inventors") || "")).map((line) => {
          const [name, pct] = line.split("|").map((s) => s.trim());
          return { name, contributionPercent: Number(pct || 0) };
        }),
        projectId: str(fd, "projectId"), disclosureBlobUrl: String(fd.get("disclosureBlobUrl")),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">New IP disclosure (inventors must sum to 100%)</p>
      <label className="block space-y-1 text-sm sm:col-span-2">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Type<select name="ipType" className={selectCls}>{["INVENTION", "UTILITY_MODEL", "INDUSTRIAL_DESIGN", "TRADEMARK", "COPYRIGHT", "TRADE_SECRET", "PLANT_VARIETY", "LAYOUT_DESIGN", "NEW_KNOWLEDGE", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Description (min 10 chars)<textarea name="description" required rows={3} className={selectCls} /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Inventors — Name | Percent per line<textarea name="inventors" required rows={3} className={selectCls} placeholder={"Maria Santos | 60\nJose Rizal | 40"} /></label>
      <label className="block space-y-1 text-sm">Disclosure document URL<Input name="disclosureBlobUrl" required /></label>
      <label className="block space-y-1 text-sm">Project<select name="projectId" className={selectCls} defaultValue=""><option value="">— none —</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create disclosure</Button></div>
    </form>
  );
}

export function IpDisclosureActions({ disclosureId, status }: { disclosureId: string; status: string }) {
  const { run, msg } = useRun2();
  return (
    <span className="inline-flex flex-wrap gap-1">
      {status === "DRAFT" && <Button size="sm" onClick={() => void run("Disclosure submitted", () => submitIPDisclosure(disclosureId))}>Submit disclosure</Button>}
      <Button size="sm" variant="outline" onClick={async () => { const r = window.prompt("Strategy notes (optional)"); await run("TTC review recorded", () => recordTTCReview(disclosureId, { ttcNotes: r ?? undefined, protectionStrategy: "FILE_PATENT", commercialPotential: "MEDIUM" })); }}>Record TTC review</Button>
      <Button size="sm" onClick={() => void run("Approved for protection", () => decideDisclosure(disclosureId, { status: "APPROVED_FOR_PROTECTION" }))}>Approve protection</Button>
      <Button size="sm" variant="outline" onClick={() => void run("Approved for publication", () => decideDisclosure(disclosureId, { status: "APPROVED_FOR_PUBLICATION" }))}>Approve publication</Button>
      <Button size="sm" variant="destructive" onClick={() => void run("Rejected", () => decideDisclosure(disclosureId, { status: "REJECTED" }))}>Reject</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function IpApplicationForm({ disclosureId }: { disclosureId: string }) {
  const { run, msg } = useRun2();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("IP application created", () => createIPApplication(disclosureId, {
        applicationType: String(fd.get("applicationType")), jurisdiction: String(fd.get("jurisdiction") || "PH"),
        attorneyFirm: str(fd, "attorneyFirm"), attorneyReference: str(fd, "attorneyReference"),
      }));
    }}>
      <label className="block space-y-1 text-sm">Type<select name="applicationType" className={selectCls}>{["INVENTION_PATENT", "UTILITY_MODEL", "INDUSTRIAL_DESIGN", "TRADEMARK", "COPYRIGHT", "PLANT_VARIETY", "TRADE_SECRET", "PCT_APPLICATION", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Jurisdiction<Input name="jurisdiction" defaultValue="PH" /></label>
      <label className="block space-y-1 text-sm">Attorney firm<Input name="attorneyFirm" /></label>
      <Button type="submit" size="sm" variant="outline">Create application</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function IpApplicationActions({ applicationId }: { applicationId: string }) {
  const { run, msg } = useRun2();
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Button size="sm" variant="outline" onClick={async () => { const n = window.prompt("IPOPHL application number"); const d = window.prompt("Filing date (YYYY-MM-DD)"); if (n && d) await run("Filing recorded", () => recordFiling(applicationId, { applicationNumber: n, filingDate: d })); }}>Record filing</Button>
      <Button size="sm" variant="outline" onClick={async () => { const n = window.prompt("Grant number"); const d = window.prompt("Grant date (YYYY-MM-DD)"); if (n && d) await run("Grant recorded", () => recordGrant(applicationId, { grantDate: d, grantNumber: n })); }}>Record grant</Button>
      <Button size="sm" variant="outline" onClick={async () => { const amt = window.prompt("Cumulative cost to date (PHP)"); if (amt) await run("Renewal info recorded", () => recordRenewal(applicationId, { costToDate: Number(amt), renewalDueAt: new Date(Date.now() + 365 * 86400000).toISOString() })); }}>Record renewal/cost</Button>
      <Button size="sm" variant="destructive" onClick={async () => { const r = window.prompt("Abandonment reason"); if (r) await run("Application abandoned", () => abandonApplication(applicationId, r)); }}>Abandon</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function CommercializationForm({ applicationId }: { applicationId: string }) {
  const { run, msg } = useRun2();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Commercialization created", () => createCommercialization(applicationId, {
        licenseType: String(fd.get("licenseType")), licenseeName: String(fd.get("licenseeName")), licenseeOrg: str(fd, "licenseeOrg"),
        agreementDate: String(fd.get("agreementDate")), effectiveFrom: String(fd.get("effectiveFrom")),
        royaltyRate: num(fd, "royaltyRate"), upfrontFee: num(fd, "upfrontFee"),
        institutionSharePercent: num(fd, "institutionShare"), inventorsSharePercent: num(fd, "inventorsShare"),
        agreementBlobUrl: str(fd, "agreementBlobUrl"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">New commercialization (shares must sum to 100 — RA 9500)</p>
      <label className="block space-y-1 text-sm">License type<select name="licenseType" className={selectCls}>{["EXCLUSIVE", "NON_EXCLUSIVE", "SOLE", "CO_OWNERSHIP", "ASSIGNMENT", "OPTION", "SPIN_OFF", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Licensee<Input name="licenseeName" required /></label>
      <label className="block space-y-1 text-sm">Royalty %<Input name="royaltyRate" type="number" min={0} max={100} step="0.01" /></label>
      <label className="block space-y-1 text-sm">Institution share %<Input name="institutionShare" type="number" min={0} max={100} placeholder="60" /></label>
      <label className="block space-y-1 text-sm">Inventors share %<Input name="inventorsShare" type="number" min={0} max={100} placeholder="40" /></label>
      <label className="block space-y-1 text-sm">Agreement date<Input name="agreementDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">Effective from<Input name="effectiveFrom" type="date" required /></label>
      <label className="block space-y-1 text-sm">Agreement URL<Input name="agreementBlobUrl" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create commercialization</Button></div>
    </form>
  );
}

export function CommercializationActions({ id }: { id: string }) {
  const { run, msg } = useRun2();
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Button size="sm" variant="outline" onClick={async () => { const a = window.prompt("Revenue amount (PHP)"); if (a) await run("Revenue recorded", () => recordRevenue(id, { amount: Number(a), source: "manual entry", receivedAt: new Date().toISOString() })); }}>Record revenue</Button>
      <Button size="sm" onClick={() => void run("Shares distributed", () => distributeShares(id))}>Distribute shares</Button>
      <Button size="sm" variant="destructive" onClick={async () => { const r = window.prompt("Termination reason"); if (r) await run("Terminated", () => terminateCommercialization(id, r)); }}>Terminate</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

// ── Extension ────────────────────────────────────────────────────────────────
export function ExtensionProgramForm({ departments, campuses, faculty, centers }: { departments: Array<{ id: string; code: string }>; campuses: Array<{ id: string; code: string }>; faculty: Array<{ id: string; label: string }>; centers: Array<{ id: string; code: string }> }) {
  const { run, msg } = useRun2();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Extension program created", () => createExtensionProgram({
        code: String(fd.get("code")), name: String(fd.get("name")), description: str(fd, "description"),
        thematicArea: String(fd.get("thematicArea")), extensionType: String(fd.get("extensionType")),
        leadCenterId: str(fd, "leadCenterId"), departmentId: String(fd.get("departmentId")), campusId: String(fd.get("campusId")),
        leadFacultyId: String(fd.get("leadFacultyId")),
        partnerBeneficiaryJson: lines(String(fd.get("partners") || "")).map((line) => {
          const [type, name] = line.split("|").map((s) => s.trim());
          return { type: (type || "Communities") as "Communities", name: name || line };
        }),
        targetCommunitiesJson: lines(String(fd.get("communities") || "")).map((line) => {
          const [region, province, city, barangay] = line.split("|").map((s) => s.trim());
          return { region: region || "Region VI", province, city, barangay };
        }),
        targetBeneficiaries: num(fd, "targetBeneficiaries"),
        startDate: String(fd.get("startDate")), endDate: str(fd, "endDate"),
        budgetSource: str(fd, "budgetSource"), budgetAmount: num(fd, "budgetAmount"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">New extension program</p>
      <label className="block space-y-1 text-sm">Code<Input name="code" required /></label>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Thematic area<select name="thematicArea" className={selectCls}>{["AGRICULTURE_FISHERIES", "HEALTH", "NUTRITION", "EDUCATION", "LITERACY", "LIVELIHOOD_ENTREPRENEURSHIP", "ENVIRONMENT_CLIMATE", "DISASTER_RISK_REDUCTION", "GOVERNANCE_CIVIC_ENGAGEMENT", "ICT_DIGITAL_LITERACY", "GENDER_YOUTH", "INDIGENOUS_PEOPLES", "TOURISM_HERITAGE", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Type<select name="extensionType" className={selectCls}>{["COMMUNITY_OUTREACH", "TRAINING_CAPACITY_BUILDING", "RESEARCH_BASED_INTERVENTION", "TECHNICAL_ADVISORY", "POLICY_SUPPORT", "ADVOCACY", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Department<select name="departmentId" className={selectCls} required>{departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Campus<select name="campusId" className={selectCls} required>{campuses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Lead faculty<select name="leadFacultyId" className={selectCls} required>{faculty.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Center<select name="leadCenterId" className={selectCls} defaultValue=""><option value="">—</option>{centers.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Start<Input name="startDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">End<Input name="endDate" type="date" /></label>
      <label className="block space-y-1 text-sm">Target beneficiaries<Input name="targetBeneficiaries" type="number" min={0} /></label>
      <label className="block space-y-1 text-sm">Budget source<Input name="budgetSource" /></label>
      <label className="block space-y-1 text-sm">Budget amount<Input name="budgetAmount" type="number" min={0} step="0.01" /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Partners — Type | Name per line (LGUs/POs/NGOs/Schools/Communities)<textarea name="partners" required rows={2} className={selectCls} placeholder={"LGUs | Municipality of Hamtic"} /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Target communities — Region | Province | City | Barangay per line<textarea name="communities" required rows={2} className={selectCls} placeholder={"Region VI | Antique | Hamtic | Poblacion"} /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create program</Button></div>
    </form>
  );
}

export function ExtensionWorkflowButtons({ programId, status }: { programId: string; status: string }) {
  const { run, msg } = useRun2();
  return (
    <span className="inline-flex flex-wrap gap-1">
      {status === "PLANNED" && <Button size="sm" onClick={() => void run("Program approved", () => approveExtensionProgram(programId))}>Approve</Button>}
      {status === "APPROVED" && <Button size="sm" onClick={() => void run("Program activated", () => activateExtensionProgram(programId))}>Activate</Button>}
      {status === "ACTIVE" && <Button size="sm" variant="outline" onClick={async () => { const s = window.prompt("Impact summary (min 20 chars)"); if (s) await run("Program completed", () => completeExtensionProgram(programId, { actualEndDate: new Date().toISOString(), impactSummary: s })); }}>Complete</Button>}
      <Button size="sm" variant="destructive" onClick={async () => { const r = window.prompt("Termination reason"); if (r) await run("Program terminated", () => terminateExtensionProgram(programId, r)); }}>Terminate</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function ExtensionActivityForm({ programId }: { programId: string }) {
  const { run, msg } = useRun2();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Activity created", () => createExtensionActivity(programId, {
        title: String(fd.get("title")), activityType: String(fd.get("activityType")),
        scheduledAt: String(fd.get("scheduledAt")), venue: str(fd, "venue"),
        mode: String(fd.get("mode") || "IN_PERSON"), participantType: str(fd, "participantType"),
        participants: Number(fd.get("participants") || 0),
      }));
    }}>
      <label className="block space-y-1 text-sm">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Type<select name="activityType" className={selectCls}>{["TRAINING", "WORKSHOP", "SEMINAR", "CONSULTATION", "TECHNICAL_ASSISTANCE", "DEMONSTRATION", "FARM_VISIT", "PLANNING_MEETING", "MONITORING", "EVALUATION", "EXHIBITION", "FAIR", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Scheduled at<Input name="scheduledAt" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">Venue<Input name="venue" /></label>
      <label className="block space-y-1 text-sm">Mode<select name="mode" className={selectCls}><option>IN_PERSON</option><option>ONLINE</option><option>HYBRID</option></select></label>
      <label className="block space-y-1 text-sm">Participant type<Input name="participantType" /></label>
      <Button type="submit" size="sm" variant="outline">Schedule activity</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function ExtensionActivityActions({ activityId }: { activityId: string }) {
  const { run, msg } = useRun2();
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Button size="sm" onClick={async () => { const r = window.prompt("Post-activity report (min 10 chars)"); if (r) await run("Activity completed", () => completeExtensionActivity(activityId, { postActivityReport: r })); }}>Complete activity</Button>
      <Button size="sm" variant="outline" onClick={async () => { const r = window.prompt("Cancellation reason"); if (r) await run("Activity cancelled", () => cancelExtensionActivity(activityId, r)); }}>Cancel</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function BeneficiaryForm({ programId }: { programId: string }) {
  const { run, msg } = useRun2();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Beneficiary registered (consent verified)", () => registerBeneficiary(programId, {
        firstName: String(fd.get("firstName")), lastName: String(fd.get("lastName")), middleName: str(fd, "middleName"),
        sex: str(fd, "sex"), birthDate: str(fd, "birthDate"), contactNumber: str(fd, "contactNumber"),
        address: String(fd.get("address")), barangay: str(fd, "barangay"), city: str(fd, "city"),
        province: str(fd, "province"), region: String(fd.get("region")), occupation: str(fd, "occupation"),
        householdSize: num(fd, "householdSize"),
        isIP: fd.get("isIP") === "on", isPWD: fd.get("isPWD") === "on", isSeniorCitizen: fd.get("isSenior") === "on", is4Ps: fd.get("is4Ps") === "on",
        educationLevel: str(fd, "educationLevel"), incomeBracket: str(fd, "incomeBracket"),
        consentObtainedAt: str(fd, "consentObtainedAt"), consentFormBlobUrl: str(fd, "consentFormBlobUrl"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Register beneficiary (DPA consent mandatory)</p>
      <label className="block space-y-1 text-sm">First name<Input name="firstName" required /></label>
      <label className="block space-y-1 text-sm">Middle name<Input name="middleName" /></label>
      <label className="block space-y-1 text-sm">Last name<Input name="lastName" required /></label>
      <label className="block space-y-1 text-sm">Sex<Input name="sex" /></label>
      <label className="block space-y-1 text-sm">Birth date<Input name="birthDate" type="date" /></label>
      <label className="block space-y-1 text-sm">Contact<Input name="contactNumber" /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Address<Input name="address" required /></label>
      <label className="block space-y-1 text-sm">Barangay<Input name="barangay" /></label>
      <label className="block space-y-1 text-sm">City/Municipality<Input name="city" /></label>
      <label className="block space-y-1 text-sm">Province<Input name="province" /></label>
      <label className="block space-y-1 text-sm">Region<Input name="region" required /></label>
      <label className="block space-y-1 text-sm">Occupation<Input name="occupation" /></label>
      <label className="block space-y-1 text-sm">Household size<Input name="householdSize" type="number" min={0} /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isIP" /> Indigenous peoples</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isPWD" /> PWD</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isSenior" /> Senior citizen</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is4Ps" /> 4Ps</label>
      <label className="block space-y-1 text-sm">Education level<Input name="educationLevel" /></label>
      <label className="block space-y-1 text-sm">Income bracket<Input name="incomeBracket" /></label>
      <label className="block space-y-1 text-sm">Consent obtained<input name="consentObtainedAt" type="datetime-local" className="flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm" /></label>
      <label className="block space-y-1 text-sm">Consent form URL<Input name="consentFormBlobUrl" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Register beneficiary</Button></div>
    </form>
  );
}

export function BeneficiaryBulkForm({ programId }: { programId: string }) {
  const { run, msg } = useRun2();
  return (
    <form className="space-y-2 rounded-md border p-3" action={async (fd) => {
      await run("Beneficiaries imported", () => bulkImportBeneficiaries(programId, String(fd.get("csvText") || "")));
    }}>
      <p className="font-semibold">Bulk import (CSV: firstname,lastname,address,region,consentobtainedat,consentformbloburl,…)</p>
      <textarea name="csvText" required rows={4} className={selectCls} placeholder={"firstname,lastname,address,region,city,province,barangay,contactnumber,occupation,consentobtainedat,consentformbloburl"} />
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
      <div><Button type="submit" size="sm" variant="outline">Import CSV</Button></div>
    </form>
  );
}

export function AnonymizeBeneficiaryButton({ beneficiaryId }: { beneficiaryId: string }) {
  const { run } = useRun2();
  return <Button size="sm" variant="destructive" onClick={async () => { const r = window.prompt("Anonymization reason (DPA erasure)"); if (r) await run("Beneficiary anonymized", () => anonymizeBeneficiary(beneficiaryId, r)); }}>Anonymize (DPA erasure)</Button>;
}

export function AttendanceMarkForm({ activityId, beneficiaries }: { activityId: string; beneficiaries: Array<{ id: string; label: string }> }) {
  const { run, msg } = useRun2();
  return (
    <form className="space-y-2 rounded-md border p-3" action={async (fd) => {
      const ids = beneficiaries.map((b) => b.id).filter((id) => fd.get(`att-${id}`) === "on");
      await run("Attendance recorded", () => recordActivityAttendance(activityId, ids));
    }}>
      <p className="font-semibold">Mark attendance</p>
      <div className="flex flex-wrap gap-3">
        {beneficiaries.map((b) => (
          <label key={b.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name={`att-${b.id}`} /> {b.label}</label>
        ))}
      </div>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
      <div><Button type="submit" size="sm" variant="outline">Record attendance</Button></div>
    </form>
  );
}

export function ImpactAssessmentForm({ programId }: { programId: string }) {
  const { run, msg } = useRun2();
  return (
    <form className={gridForm} action={async (fd) => {
      const findings: Record<string, unknown> = {};
      for (const line of lines(String(fd.get("findings") || ""))) {
        const [k, v] = line.split(":").map((s) => s.trim());
        if (k) findings[k] = Number(v) || v;
      }
      await run("Impact assessment submitted", () => submitImpactAssessment(programId, {
        assessmentType: String(fd.get("assessmentType")), assessmentDate: String(fd.get("assessmentDate")),
        assessorName: String(fd.get("assessorName")), methodology: String(fd.get("methodology")),
        sampleSize: num(fd, "sampleSize"), findingsJson: findings,
        recommendationsJson: lines(String(fd.get("recommendations") || "")),
        reportBlobUrl: str(fd, "reportBlobUrl"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Submit impact assessment</p>
      <label className="block space-y-1 text-sm">Type<select name="assessmentType" className={selectCls}>{["BASELINE", "MIDTERM", "ENDLINE", "IMPACT_EVALUATION", "EX_POST", "SOCIO_ECONOMIC", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Date<Input name="assessmentDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">Assessor<Input name="assessorName" required /></label>
      <label className="block space-y-1 text-sm">Sample size<Input name="sampleSize" type="number" min={0} /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Methodology<Input name="methodology" required /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Findings — key: value per line<textarea name="findings" rows={3} className={selectCls} placeholder={"avg_income: 8500\nfood_security_score: 3.2"} /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Recommendations (one per line)<textarea name="recommendations" rows={2} className={selectCls} /></label>
      <label className="block space-y-1 text-sm">Report URL<Input name="reportBlobUrl" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Submit assessment</Button></div>
    </form>
  );
}

// ── Faculty development & incentives ─────────────────────────────────────────
export function DevelopmentGrantForm({ facultyId }: { facultyId: string }) {
  const { run, msg } = useRun2();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Development grant submitted", () => submitDevelopmentGrant(facultyId, {
        grantType: String(fd.get("grantType")), title: String(fd.get("title")), description: str(fd, "description"),
        fundingAgency: str(fd, "fundingAgency"), amount: num(fd, "amount"),
        startDate: String(fd.get("startDate")), endDate: String(fd.get("endDate")),
        applicationBlobUrl: String(fd.get("applicationBlobUrl")),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Apply for faculty development grant</p>
      <label className="block space-y-1 text-sm">Type<select name="grantType" className={selectCls}>{["SCHOLARSHIP_MASTERS", "SCHOLARSHIP_DOCTORATE", "STUDY_LEAVE", "SABBATICAL", "SHORT_TERM_TRAINING", "CONFERENCE_TRAVEL", "EXCHANGE_PROGRAM", "RESEARCH_VISIT", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Funding agency<Input name="fundingAgency" placeholder="CHED / DOST / Fulbright" /></label>
      <label className="block space-y-1 text-sm">Amount<Input name="amount" type="number" min={0} step="0.01" /></label>
      <label className="block space-y-1 text-sm">Start<Input name="startDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">End<Input name="endDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">Application URL<Input name="applicationBlobUrl" required /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Submit application</Button></div>
    </form>
  );
}

export function DevelopmentGrantActions({ grantId }: { grantId: string }) {
  const { run, msg } = useRun2();
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Button size="sm" onClick={async () => { const u = window.prompt("Approval letter URL (optional)"); await run("Grant approved", () => approveDevelopmentGrant(grantId, { approvalBlobUrl: u ?? undefined })); }}>Approve</Button>
      <Button size="sm" variant="outline" onClick={async () => { const u = window.prompt("Final report URL"); if (u) await run("Grant completed", () => completeDevelopmentGrant(grantId, { finalReportBlobUrl: u })); }}>Complete</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function PublicationIncentiveForm({ facultyId }: { facultyId: string }) {
  const { run, msg } = useRun2();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Incentive submitted", () => submitPublicationIncentive(facultyId, {
        title: String(fd.get("title")), venue: String(fd.get("venue")), publicationDate: String(fd.get("publicationDate")),
        doi: str(fd, "doi"), indexingBody: str(fd, "indexingBody"), quartile: str(fd, "quartile"),
        impactFactor: num(fd, "impactFactor"),
        correspondingAuthor: fd.get("corresponding") === "on", primaryAuthor: fd.get("primary") === "on",
        authorPosition: str(fd, "authorPosition"), incentiveCategory: String(fd.get("incentiveCategory")),
        proofBlobUrl: str(fd, "proofBlobUrl"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Submit publication incentive claim</p>
      <label className="block space-y-1 text-sm sm:col-span-2">Paper title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Venue<Input name="venue" required /></label>
      <label className="block space-y-1 text-sm">Publication date<Input name="publicationDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">DOI<Input name="doi" placeholder="10.xxxx/…" /></label>
      <label className="block space-y-1 text-sm">Indexing<select name="indexingBody" className={selectCls} defaultValue=""><option value="">—</option><option>Scopus</option><option>Web of Science</option><option>CHED-recognized</option><option>International</option></select></label>
      <label className="block space-y-1 text-sm">Quartile<select name="quartile" className={selectCls} defaultValue=""><option value="">—</option><option>Q1</option><option>Q2</option><option>Q3</option><option>Q4</option></select></label>
      <label className="block space-y-1 text-sm">Impact factor<Input name="impactFactor" type="number" step="0.001" min={0} /></label>
      <label className="block space-y-1 text-sm">Incentive category<Input name="incentiveCategory" required /></label>
      <label className="block space-y-1 text-sm">Proof URL<Input name="proofBlobUrl" /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="corresponding" /> Corresponding author</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="primary" /> Primary author</label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Submit claim</Button></div>
    </form>
  );
}

export function IncentiveReviewButtons({ id }: { id: string }) {
  const { run, msg } = useRun2();
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Button size="sm" onClick={async () => { const a = window.prompt("Incentive amount (PHP)"); await run("Incentive approved", () => reviewPublicationIncentive(id, { status: "APPROVED", incentiveAmount: a ? Number(a) : undefined })); }}>Approve</Button>
      <Button size="sm" variant="outline" onClick={() => void run("Incentive rejected", () => reviewPublicationIncentive(id, { status: "REJECTED" }))}>Reject</Button>
      <Button size="sm" variant="secondary" onClick={async () => { const r = window.prompt("Payment reference"); await run("Incentive paid", () => markPublicationIncentivePaid(id, { paymentReference: r ?? undefined })); }}>Mark paid</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

// ── Knowledge ────────────────────────────────────────────────────────────────
export function KnowledgeArticleForm({ departments }: { departments: Array<{ id: string; code: string }> }) {
  const { run, msg } = useRun2();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Knowledge article created", () => createKnowledgeArticle({
        title: String(fd.get("title")), summary: str(fd, "summary"), content: String(fd.get("content")),
        category: String(fd.get("category")), tagsJson: csvList(String(fd.get("tags") || "")),
        ownerDepartmentId: str(fd, "ownerDepartmentId"),
        visibility: String(fd.get("visibility")),
        reviewCycleMonths: num(fd, "reviewCycleMonths"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">New knowledge article</p>
      <label className="block space-y-1 text-sm sm:col-span-2">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Category<select name="category" className={selectCls}>{["POLICY", "PROCEDURE", "GUIDELINE", "FAQ", "BEST_PRACTICE", "TEMPLATE", "FORM", "TRAINING_MATERIAL", "MEMORANDUM", "ANNOUNCEMENT", "OTHER"].map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Visibility<select name="visibility" className={selectCls}>{["PUBLIC", "INSTITUTION", "DEPARTMENT", "RESTRICTED", "ADMIN_ONLY"].map((v) => <option key={v}>{v}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Owner department<select name="ownerDepartmentId" className={selectCls} defaultValue=""><option value="">—</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Review cycle (months)<Input name="reviewCycleMonths" type="number" min={1} /></label>
      <label className="block space-y-1 text-sm">Tags (comma list)<Input name="tags" /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Summary<Input name="summary" /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Content (sanitized markdown/HTML)<textarea name="content" required rows={6} className={selectCls} /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create article</Button></div>
    </form>
  );
}

export function KnowledgeArticleActions({ id, status }: { id: string; status: string }) {
  const { run, msg } = useRun2();
  return (
    <span className="inline-flex flex-wrap gap-1">
      {status === "DRAFT" && <Button size="sm" variant="outline" onClick={() => void run("Submitted for review", () => submitForReview(id))}>Submit for review</Button>}
      {status === "UNDER_REVIEW" && <Button size="sm" onClick={() => void run("Article approved", () => approveArticle(id))}>Approve</Button>}
      {status === "APPROVED" && <Button size="sm" onClick={() => void run("Article published", () => publishArticle(id))}>Publish</Button>}
      <Button size="sm" variant="outline" onClick={() => void run("Marked helpful", () => markHelpful(id, true))}>Helpful</Button>
      <Button size="sm" variant="outline" onClick={async () => { const r = window.prompt("Archive reason"); if (r) await run("Article archived", () => archiveArticle(id, r)); }}>Archive</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function PolicyForm() {
  const { run, msg } = useRun2();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Policy created (DRAFT)", () => createPolicyDocument({
        code: String(fd.get("code")), title: String(fd.get("title")), documentNumber: String(fd.get("documentNumber")),
        category: String(fd.get("category")), summary: str(fd, "summary"), content: String(fd.get("content")),
        effectiveDate: String(fd.get("effectiveDate")), approvingBody: String(fd.get("approvingBody")),
        resolutionNumber: str(fd, "resolutionNumber"), fullTextBlobUrl: str(fd, "fullTextBlobUrl"),
        keywordsJson: csvList(String(fd.get("keywords") || "")),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">New policy document</p>
      <label className="block space-y-1 text-sm">Code<Input name="code" required /></label>
      <label className="block space-y-1 text-sm">Document number<Input name="documentNumber" required /></label>
      <label className="block space-y-1 text-sm">Category<select name="category" className={selectCls}>{["ACADEMIC", "STUDENT_AFFAIRS", "HR_FACULTY", "FINANCE", "PROCUREMENT", "ICT_DATA_SECURITY", "RESEARCH", "EXTENSION", "INTELLECTUAL_PROPERTY", "ACCREDITATION", "GOVERNANCE", "OTHER"].map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Effective date<Input name="effectiveDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">Approving body<Input name="approvingBody" required placeholder="Board of Regents" /></label>
      <label className="block space-y-1 text-sm">Resolution number<Input name="resolutionNumber" /></label>
      <label className="block space-y-1 text-sm">Keywords (comma list)<Input name="keywords" /></label>
      <label className="block space-y-1 text-sm">Full-text PDF URL<Input name="fullTextBlobUrl" /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Summary<Input name="summary" /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Content<textarea name="content" required rows={5} className={selectCls} /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create policy (DRAFT)</Button></div>
    </form>
  );
}

export function PolicyActions({ id }: { id: string }) {
  const { run, msg } = useRun2();
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Button size="sm" onClick={async () => { const b = window.prompt("Approving body"); const r = window.prompt("Resolution number (optional)"); if (b) await run("Policy approved (ACTIVE)", () => approvePolicy(id, { approvedById: id, approvingBody: b, resolutionNumber: r ?? undefined })); }}>Approve</Button>
      <Button size="sm" variant="outline" onClick={async () => { const s = window.prompt("Change summary"); if (s) await run("Policy amended (new version)", () => amendPolicy(id, { changeSummary: s })); }}>Amend</Button>
      <Button size="sm" variant="destructive" onClick={async () => { const r = window.prompt("Repeal reason"); if (r) await run("Policy repealed", () => repealPolicy(id, r)); }}>Repeal</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function DocumentControlForm({ departments }: { departments: Array<{ id: string; code: string }> }) {
  const { run, msg } = useRun2();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Controlled document registered", () => createDocumentControlRecord({
        documentType: String(fd.get("documentType")), title: String(fd.get("title")), version: String(fd.get("version")),
        ownerDepartmentId: str(fd, "ownerDepartmentId"), effectiveDate: String(fd.get("effectiveDate")),
        nextReviewDate: str(fd, "nextReviewDate"), blobUrl: String(fd.get("blobUrl")),
        changeSummary: str(fd, "changeSummary"),
        distributionJson: csvList(String(fd.get("distribution") || "")),
        supersedesId: str(fd, "supersedesId"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Register controlled document</p>
      <label className="block space-y-1 text-sm">Type<select name="documentType" className={selectCls}>{["PROCEDURE", "WORK_INSTRUCTION", "FORM", "TEMPLATE", "MANUAL", "SPECIFICATION", "STANDARD", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Version<Input name="version" required placeholder="1.0" /></label>
      <label className="block space-y-1 text-sm">Owner department<select name="ownerDepartmentId" className={selectCls} defaultValue=""><option value="">—</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Effective<Input name="effectiveDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">Next review<Input name="nextReviewDate" type="date" /></label>
      <label className="block space-y-1 text-sm">Document URL<Input name="blobUrl" required /></label>
      <label className="block space-y-1 text-sm">Supersedes record ID<Input name="supersedesId" /></label>
      <label className="block space-y-1 text-sm">Distribution (comma user IDs)<Input name="distribution" /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Change summary<Input name="changeSummary" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Register document</Button></div>
    </form>
  );
}

export function DocumentControlActions({ id }: { id: string }) {
  const { run, msg } = useRun2();
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Button size="sm" variant="outline" onClick={async () => { await run("Document reviewed", () => reviewDocument(id, { reviewedById: id, nextReviewDate: new Date(Date.now() + 365 * 86400000).toISOString() })); }}>Record review (+1y)</Button>
      <Button size="sm" variant="destructive" onClick={async () => { const r = window.prompt("Obsolescence reason"); if (r) await run("Marked obsolete", () => markObsolete(id, r)); }}>Mark obsolete</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function CoePackButton() {
  const { run, msg } = useRun2();
  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" onClick={() => void run("COE/COD evidence pack generated", () => generateCoeEvidencePack())}>Generate COE/COD evidence pack</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
