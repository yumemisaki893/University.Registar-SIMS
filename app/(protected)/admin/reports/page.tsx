import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { buildHemisExtract, buildProgramExtract, buildGraduateExtract } from "@/lib/reports/hemis";
import { getEnrollmentSummary, getObeRollup } from "@/lib/reports/summary";
import { getGradeDistribution } from "@/lib/reports/grades";
import { computeAttainmentFromCompletions } from "@/lib/obe/attainment";
import { prisma as db } from "@/lib/prisma";
import { ReportsClient } from "@/components/admin/reports-client";
import { GraduatesExport, HeidaExport } from "@/components/admin/reports-tabs-client";
import { DocumentLogExport as DocumentLogExportClient } from "@/components/admin/document-log-export";
import { ChedExportButtons } from "@/components/finance/ched-export";
import { generateRA10931Report as RA10931Report } from "@/lib/finance/ched";
const RA10931 = { generateRA10931Report: RA10931Report };

const TABS = [
  { key: "hemis", label: "HEMIS Extract" },
  { key: "heida", label: "HEIDA Extract" },
  { key: "summary", label: "Enrollment Summary" },
  { key: "obe", label: "OBE Attainment" },
  { key: "graduates", label: "Graduates" },
  { key: "load", label: "Faculty Load" },
  { key: "distribution", label: "Grade Distribution" },
  { key: "documents", label: "Document Log" },
  { key: "gradsummary", label: "Graduation Summary" },
  { key: "clearance", label: "Clearance Bottlenecks" },
  { key: "transferlog", label: "Transfer Log" },
  { key: "docqueue", label: "Document Queue" },
  { key: "holds", label: "Hold Report" },
  { key: "collections", label: "Collections" },
  { key: "aging", label: "Receivables Aging" },
  { key: "discounts", label: "Discount Utilization" },
  { key: "scholarships", label: "Scholarships & Grants" },
  { key: "tes", label: "TES Liquidation" },
  { key: "ra10931", label: "RA 10931 FHE" },
  { key: "conduct", label: "Conduct Summary" },
  { key: "attendance", label: "Attendance Compliance" },
  { key: "evalrollup", label: "Faculty Evaluations" },
  { key: "warnings", label: "Early Warnings" },
  { key: "apiusage", label: "API Usage" },
  { key: "accrevidence", label: "Accreditation Evidence" },
  { key: "programreviews", label: "Program Reviews" },
  { key: "curriculumrevs", label: "Curriculum Revisions" },
  { key: "ciclog", label: "CI Cycles" },
  { key: "warehouselog", label: "Warehouse Refresh" },
  { key: "libraryutil", label: "Library Utilization" },
  { key: "healthstats", label: "Health Statistics" },
  { key: "dormoccupancy", label: "Dormitory Occupancy" },
  { key: "careerplacement", label: "Career Placement" },
  { key: "orgparticipation", label: "Org Participation" },
  { key: "athleticelig", label: "Athletic Eligibility" },
  { key: "ojtcompliance", label: "OJT Compliance" },
  { key: "gradstudies", label: "Graduate Studies" },
  { key: "credissuance", label: "Micro-Credentials" },
  { key: "alumniengagement", label: "Alumni Engagement" },
  { key: "lmshealth", label: "LMS Health" },
] as const;

async function ReportsPageContent({ searchParams }: PageProps<"/admin/reports">) {
  const actor = await requireRole("ADMIN", "REGISTRAR");
  const sp = await searchParams;
  const tabRaw = typeof sp?.tab === "string" ? sp.tab : "hemis";
  const tab = (TABS.some((t) => t.key === tabRaw) ? tabRaw : "hemis") as (typeof TABS)[number]["key"];
  const terms = await prisma.term.findMany({ orderBy: { startDate: "desc" }, select: { id: true, code: true, label: true } });
  const selected = typeof sp?.termId === "string" ? sp.termId : terms.find((t) => t.code)?.id ?? terms[0]?.id;
  const activeTerm = terms.length > 0 ? await prisma.term.findFirst({ where: { active: true }, select: { id: true } }) : null;
  const effectiveTermId = selected ?? activeTerm?.id ?? terms[0]?.id;

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Reports</h1>
      <nav className="flex flex-wrap gap-1 border-b" aria-label="Report tabs">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/admin/reports?tab=${t.key}${effectiveTermId ? `&termId=${effectiveTermId}` : ""}`}
            className={`px-3 py-2 text-sm ${t.key === tab ? "border-b-2 border-primary font-medium" : "text-muted-foreground hover:text-foreground"}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "hemis" && <HemisTab termId={effectiveTermId} actorId={actor.id} terms={terms} />}
      {tab === "heida" && <HeidaTab termId={effectiveTermId} />}
      {tab === "summary" && <SummaryTab termId={effectiveTermId} />}
      {tab === "obe" && <ObeTab mode={typeof sp?.obeMode === "string" && sp.obeMode === "inferred" ? "inferred" : "assessed"} />}
      {tab === "graduates" && <GraduatesTab academicYear={typeof sp?.ay === "string" ? sp.ay : undefined} />}
      {tab === "load" && <FacultyLoadTab termId={effectiveTermId} />}
      {tab === "distribution" && <GradeDistributionTab termId={effectiveTermId} />}
      {tab === "documents" && <DocumentLogTab />}
      {tab === "gradsummary" && <GraduationSummaryTab />}
      {tab === "clearance" && <ClearanceBottleneckTab />}
      {tab === "transferlog" && <TransferLogTab />}
      {tab === "docqueue" && <DocumentQueueTab />}
      {tab === "holds" && <HoldReportTab />}
      {tab === "collections" && <CollectionsTab termId={effectiveTermId} />}
      {tab === "aging" && <AgingTab />}
      {tab === "discounts" && <DiscountUtilTab />}
      {tab === "scholarships" && <ScholarshipSummaryTab />}
      {tab === "tes" && <TesTab termId={effectiveTermId} />}
      {tab === "ra10931" && <Ra10931Tab />}
      {tab === "conduct" && <ConductSummaryTab />}
      {tab === "attendance" && <AttendanceComplianceTab termId={effectiveTermId} />}
      {tab === "evalrollup" && <EvalRollupTab />}
      {tab === "warnings" && <WarningsTab />}
      {tab === "apiusage" && <ApiUsageTab />}
      {tab === "accrevidence" && <AccredEvidenceTab />}
      {tab === "programreviews" && <ProgramReviewsTab />}
      {tab === "curriculumrevs" && <CurriculumRevsTab />}
      {tab === "ciclog" && <CICyclesTab />}
      {tab === "warehouselog" && <WarehouseLogTab />}
      {tab === "libraryutil" && <LibraryUtilTab />}
      {tab === "healthstats" && <HealthStatsTab />}
      {tab === "dormoccupancy" && <DormOccupancyTab />}
      {tab === "careerplacement" && <CareerPlacementTab />}
      {tab === "orgparticipation" && <OrgParticipationTab />}
      {tab === "athleticelig" && <AthleticEligibilityTab />}
      {tab === "ojtcompliance" && <OjtComplianceTab />}
      {tab === "gradstudies" && <GradStudiesTab />}
      {tab === "credissuance" && <CredIssuanceTab />}
      {tab === "alumniengagement" && <AlumniEngagementTab />}
      {tab === "lmshealth" && <LmsHealthTab />}
    </section>
  );
}

async function HemisTab({ termId, actorId, terms }: { termId?: string; actorId: string; terms: { id: string; code: string; label: string }[] }) {
  const preview = termId ? await buildHemisExtract(termId, actorId).catch(() => null) : null;
  const snapshots = await prisma.auditLog.findMany({
    where: { action: "report.hemis.snapshot" },
    orderBy: { createdAt: "desc" },
    take: 5,
  }).catch(() => []);
  return (
    <div className="space-y-3">
      <ReportsClient terms={terms} selectedTermId={termId} />
      {preview && (
        <p className="text-sm text-muted-foreground">
          Preview: {preview.studentEnrollments.length} student-enrollment rows · {preview.subjectSections.length} subject-section rows
        </p>
      )}
      {snapshots.length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Monthly HEMIS snapshots (cron)</p>
          <ul className="mt-1 list-disc pl-5 text-muted-foreground">
            {snapshots.map((s) => {
              const after = (s.metadata as { after?: { blobUrl?: string; termCode?: string } })?.after;
              return (
                <li key={s.id}>
                  {after?.termCode ?? ""} —{" "}
                  {after?.blobUrl ? <a className="underline" href={after.blobUrl} target="_blank" rel="noreferrer">download snapshot</a> : "—"}{" "}
                  ({s.createdAt.toISOString().slice(0, 10)})
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {terms.length === 0 && <p className="text-sm text-muted-foreground">No terms exist yet.</p>}
    </div>
  );
}

async function HeidaTab({ termId }: { termId?: string }) {
  const preview = termId ? await buildProgramExtract(termId).catch(() => null) : null;
  return (
    <div className="space-y-3">
      <HeidaExport termId={termId} />
      {preview && (
        <div className="overflow-auto rounded-md border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="p-2">Program</th><th className="p-2">Year</th><th className="p-2">Students</th><th className="p-2">Units</th><th className="p-2">M/F</th>
              </tr>
            </thead>
            <tbody>
              {preview.programRows.map((r, i) => (
                <tr key={i} className="border-b last:border-0">
                  <td className="p-2">{r.program}</td><td className="p-2">{r.yearLevel}</td><td className="p-2">{r.studentCount}</td>
                  <td className="p-2">{r.totalUnits}</td><td className="p-2">{r.maleCount}/{r.femaleCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {preview.programRows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No enrollments for this term.</p>}
        </div>
      )}
    </div>
  );
}

async function SummaryTab({ termId }: { termId?: string }) {
  const summary = await getEnrollmentSummary(termId);
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">Term {summary.termCode ?? "—"} (cached, invalidated on enrollment changes)</p>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground"><th className="p-2">Program</th><th className="p-2">Year</th><th className="p-2">Students</th><th className="p-2">Enrollments</th></tr>
          </thead>
          <tbody>
            {summary.byProgramYear.map((r, i) => (
              <tr key={i} className="border-b last:border-0">
                <td className="p-2">{r.program}</td><td className="p-2">{r.yearLevel}</td><td className="p-2">{r.students}</td><td className="p-2">{r.enrollments}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {summary.byProgramYear.length === 0 && <p className="p-3 text-sm text-muted-foreground">No enrollments yet.</p>}
      </div>
    </div>
  );
}

async function ObeTab({ mode }: { mode: "assessed" | "inferred" }) {
  const rollup = mode === "assessed" ? await getObeRollup() : await getInferredRollup();
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        Average attainment ratio per program outcome × program ({mode}).
        {" "}<Link className="underline" href={`/admin/reports?tab=obe&obeMode=${mode === "assessed" ? "inferred" : "assessed"}`}>Show {mode === "assessed" ? "inferred" : "assessed"}</Link>
      </p>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="p-2">Outcome</th>
              {rollup.programs.map((p) => <th key={p} className="p-2">{p}</th>)}
            </tr>
          </thead>
          <tbody>
            {rollup.outcomes.map((po) => (
              <tr key={po} className="border-b last:border-0">
                <td className="p-2 font-medium">{po}</td>
                {rollup.programs.map((p) => {
                  const v = rollup.heatmap[po]?.[p];
                  const pct = v === undefined ? null : Math.round(v * 100);
                  return (
                    <td key={p} className="p-2">
                      {pct === null ? "—" : (
                        <span className="inline-block rounded px-2 py-0.5 text-xs" style={{ backgroundColor: `rgba(22,163,74,${0.15 + (pct / 100) * 0.6})` }}>
                          {pct}%
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {rollup.outcomes.length === 0 && <p className="p-3 text-sm text-muted-foreground">No completed mapped courses yet.</p>}
      </div>
    </div>
  );
}

async function getInferredRollup() {
  const completed = await db.enrollment.findMany({
    where: { status: "COMPLETED", softDeleted: false },
    include: { student: { select: { program: true } }, section: { include: { subject: true } } },
  });
  const byStudent = new Map<string, typeof completed>();
  for (const r of completed) byStudent.set(r.studentId, [...(byStudent.get(r.studentId) ?? []), r]);
  const sums = new Map<string, Map<string, { sum: number; n: number }>>();
  const programs = new Set<string>();
  const outcomesSet = new Set<string>();
  for (const rows of byStudent.values()) {
    const program = rows[0]!.student.program;
    programs.add(program);
    const attainment = computeAttainmentFromCompletions(
      rows.map((r) => ({ code: r.section.subject.code, grade: r.grade, outcomeMappingsJson: r.section.subject.outcomeMappingsJson })),
    );
    for (const a of attainment) {
      outcomesSet.add(a.programOutcome);
      const perPo = sums.get(a.programOutcome) ?? new Map();
      const cell = perPo.get(program) ?? { sum: 0, n: 0 };
      cell.sum += a.attainmentRatio;
      cell.n += 1;
      perPo.set(program, cell);
      sums.set(a.programOutcome, perPo);
    }
  }
  const heatmap: Record<string, Record<string, number>> = {};
  for (const [po, perPo] of sums) {
    heatmap[po] = {};
    for (const [program, cell] of perPo) heatmap[po][program] = cell.n === 0 ? 0 : cell.sum / cell.n;
  }
  return { heatmap, programs: [...programs].sort(), outcomes: [...outcomesSet].sort() };
}

async function FacultyLoadTab({ termId }: { termId?: string }) {
  const rows = await db.section.findMany({
    where: { isActive: true, ...(termId ? { termId } : {}) },
    orderBy: [{ faculty: { lastName: "asc" } }, { subject: { code: "asc" } }],
    include: { subject: true, faculty: true, term: true },
  });
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [
    "faculty,department,subjectCode,section,units,schedule,room,enrolled,capacity",
    ...rows.map((s) =>
      [
        s.faculty ? `${s.faculty.lastName}, ${s.faculty.firstName}` : "UNASSIGNED",
        s.faculty?.department ?? "",
        s.subject.code,
        s.sectionCode,
        s.subject.units,
        (s.scheduleJson as { day: string; start: string; end: string }[]).map((x) => `${x.day} ${x.start}-${x.end}`).join(" "),
        s.room ?? "",
        s.enrolledCount,
        s.capacity,
      ].map(esc).join(","),
    ),
  ].join("\n");
  return (
    <div className="space-y-2">
      <a
        className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
        href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}
        download="faculty-load.csv"
      >
        Download CSV
      </a>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground"><th className="p-2">Faculty</th><th className="p-2">Subject</th><th className="p-2">Section</th><th className="p-2">Units</th><th className="p-2">Enrolled</th><th className="p-2">Term</th></tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id} className="border-b last:border-0">
                <td className="p-2">{s.faculty ? `${s.faculty.lastName}, ${s.faculty.firstName}` : <span className="text-destructive">UNASSIGNED</span>}</td>
                <td className="p-2">{s.subject.code}</td><td className="p-2">{s.sectionCode}</td><td className="p-2">{s.subject.units}</td>
                <td className="p-2">{s.enrolledCount}/{s.capacity}</td><td className="p-2">{s.term.code}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No sections for this term.</p>}
      </div>
    </div>
  );
}

async function GradeDistributionTab({ termId }: { termId?: string }) {
  const dist = await getGradeDistribution(termId);
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">Approved grades histogram per subject (cached; invalidated on grade approval).</p>
      {dist.map((d) => (
        <div key={`${d.termCode}-${d.subjectCode}`} className="rounded-md border p-3 text-sm">
          <p className="font-medium">{d.subjectCode} <span className="text-muted-foreground">({d.termCode}, n={d.total})</span></p>
          <div className="mt-2 flex flex-wrap gap-2">
            {d.buckets.map((b) => (
              <span key={b.grade} className="rounded bg-muted px-2 py-0.5 text-xs">{b.grade}: {b.count}</span>
            ))}
          </div>
        </div>
      ))}
      {dist.length === 0 && <p className="text-sm text-muted-foreground">No approved grades yet.</p>}
    </div>
  );
}

async function DocumentLogTab() {
  const rows = await db.generatedDocument.findMany({
    orderBy: { issuedAt: "desc" },
    take: 200,
    include: { student: { select: { studentId: true, firstName: true, lastName: true } }, template: { select: { name: true } } },
  });
  return (
    <div className="space-y-2">
      <DocumentLogExport />
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground"><th className="p-2">Code</th><th className="p-2">Kind</th><th className="p-2">Student</th><th className="p-2">Purpose</th><th className="p-2">Issued</th><th className="p-2">Status</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="p-2 font-mono text-xs">{r.verificationCode}</td>
                <td className="p-2">{r.kind.replace(/_/g, " ")}</td>
                <td className="p-2">{r.student.lastName}, {r.student.firstName} ({r.student.studentId})</td>
                <td className="p-2">{r.purpose ?? "—"}</td>
                <td className="p-2">{r.issuedAt.toISOString().slice(0, 10)}</td>
                <td className="p-2">{r.revokedAt ? <span className="text-destructive">REVOKED</span> : "valid"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No documents issued yet.</p>}
      </div>
    </div>
  );
}

function DocumentLogExport() {
  return <DocumentLogExportClient />;
}

async function GraduationSummaryTab() {
  const { getGraduationSummary } = await import("@/lib/reports/graduation");
  const summary = await getGraduationSummary();
  return (
    <div className="overflow-auto rounded-md border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-muted-foreground"><th className="p-2">Academic Year</th><th className="p-2">Program</th><th className="p-2">Graduates</th><th className="p-2">Honors</th><th className="p-2">Avg. time-to-degree</th></tr>
        </thead>
        <tbody>
          {summary.byYearProgram.map((r, i) => (
            <tr key={i} className="border-b last:border-0">
              <td className="p-2">{r.academicYear}</td><td className="p-2">{r.program}</td><td className="p-2">{r.graduates}</td>
              <td className="p-2">{Object.entries(r.honorsDistribution).map(([h, n]) => `${h}: ${n}`).join(", ") || "—"}</td>
              <td className="p-2">{r.averageTimeToDegreeYears === null ? "—" : `${r.averageTimeToDegreeYears} yrs`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {summary.byYearProgram.length === 0 && <p className="p-3 text-sm text-muted-foreground">No graduates yet.</p>}
    </div>
  );
}

async function ClearanceBottleneckTab() {
  const rows = await db.clearanceItem.groupBy({
    by: ["department", "status"],
    _count: { _all: true },
  });
  const oldest = await db.clearanceItem.findMany({
    where: { status: "PENDING" },
    orderBy: { application: { appliedAt: "asc" } },
    take: 20,
    include: { application: { include: { student: { select: { studentId: true, lastName: true, firstName: true, program: true } } } } },
  });
  return (
    <div className="space-y-3">
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Department</th><th className="p-2">Status</th><th className="p-2">Count</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b last:border-0"><td className="p-2">{r.department.replace(/_/g, " ")}</td><td className="p-2">{r.status}</td><td className="p-2">{r._count._all}</td></tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No clearance items.</p>}
      </div>
      <p className="font-medium text-sm">Oldest pending</p>
      <ul className="space-y-1 text-sm text-muted-foreground">
        {oldest.map((o) => <li key={o.id}>{o.department.replace(/_/g, " ")} — {o.application.student.lastName}, {o.application.student.firstName} ({o.application.student.studentId}) · applied {o.application.appliedAt.toISOString().slice(0, 10)}</li>)}
      </ul>
    </div>
  );
}

async function TransferLogTab() {
  const rows = await db.transferCredit.findMany({
    orderBy: { createdAt: "desc" },
    take: 500,
    include: { student: { select: { studentId: true, program: true } } },
  });
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = [
    "studentId,program,externalInstitution,externalSubjectCode,externalUnits,externalGrade,status,evaluatedAt",
    ...rows.map((r) => [r.student?.studentId ?? "(applicant)", r.student?.program ?? "", r.externalInstitution, r.externalSubjectCode, r.externalUnits, r.externalGrade, r.status, r.evaluatedAt?.toISOString() ?? ""].map(esc).join(",")),
  ].join("\n");
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="transfer-log.csv">Export CSV</a>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Student</th><th className="p-2">External</th><th className="p-2">Status</th></tr></thead>
          <tbody>
            {rows.slice(0, 100).map((r) => (
              <tr key={r.id} className="border-b last:border-0"><td className="p-2">{r.student?.studentId ?? "(applicant)"}</td><td className="p-2">{r.externalInstitution} — {r.externalSubjectCode}</td><td className="p-2">{r.status}</td></tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No transfer credits.</p>}
      </div>
    </div>
  );
}

async function DocumentQueueTab() {
  const rows = await db.documentRequest.findMany({
    orderBy: { requestedAt: "asc" },
    take: 200,
    include: { student: { select: { studentId: true, program: true } } },
  });
  return (
    <div className="overflow-auto rounded-md border">
      <table className="w-full text-sm">
        <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Student</th><th className="p-2">Kind</th><th className="p-2">Status</th><th className="p-2">Requested</th><th className="p-2">Age (days)</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b last:border-0">
              <td className="p-2">{r.student.studentId} ({r.student.program})</td><td className="p-2">{r.kind.replace(/_/g, " ")}</td><td className="p-2">{r.status}</td>
              <td className="p-2">{r.requestedAt.toISOString().slice(0, 10)}</td>
              {/* eslint-disable-next-line react-hooks/purity -- server component, computed once per request */}
              <td className="p-2">{Math.floor((Date.now() - r.requestedAt.getTime()) / 86400000)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">Queue empty.</p>}
    </div>
  );
}

async function HoldReportTab() {
  const rows = await db.hold.findMany({
    orderBy: { createdAt: "desc" },
    take: 500,
    include: { student: { select: { studentId: true, program: true } } },
  });
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = [
    "studentId,program,type,severity,reason,createdAt,releasedAt",
    ...rows.map((r) => [r.student?.studentId ?? "(applicant)", r.student?.program ?? "", r.type, r.severity, r.reason, r.createdAt.toISOString(), r.releasedAt?.toISOString() ?? ""].map(esc).join(",")),
  ].join("\n");
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="hold-report.csv">Export CSV</a>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Student</th><th className="p-2">Type</th><th className="p-2">Severity</th><th className="p-2">Reason</th><th className="p-2">Status</th></tr></thead>
          <tbody>
            {rows.slice(0, 100).map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="p-2">{r.student?.studentId ?? "(applicant)"}</td><td className="p-2">{r.type}</td><td className="p-2">{r.severity}</td><td className="p-2">{r.reason}</td>
                <td className="p-2">{r.releasedAt ? "released" : "ACTIVE"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No holds.</p>}
      </div>
    </div>
  );
}

async function CollectionsTab({ termId }: { termId?: string }) {
  const assessments = await db.feeAssessment.findMany({
    where: { ...(termId ? { termId } : {}), status: { not: "CANCELLED" } },
    include: { student: { select: { program: true } } },
  });
  const byProgram = new Map<string, { assessed: number; paid: number }>();
  for (const a of assessments) {
    const e = byProgram.get(a.student.program) ?? { assessed: 0, paid: 0 };
    e.assessed += Number(a.totalAssessed.toFixed(2));
    e.paid += Number(a.amountPaid.toFixed(2));
    byProgram.set(a.student.program, e);
  }
  return (
    <div className="overflow-auto rounded-md border">
      <table className="w-full text-sm">
        <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Program</th><th className="p-2">Assessed</th><th className="p-2">Collected</th><th className="p-2">Outstanding</th><th className="p-2">Collection rate</th></tr></thead>
        <tbody>
          {[...byProgram.entries()].map(([program, v]) => (
            <tr key={program} className="border-b last:border-0">
              <td className="p-2">{program}</td><td className="p-2">{v.assessed.toFixed(2)}</td><td className="p-2">{v.paid.toFixed(2)}</td>
              <td className="p-2">{(v.assessed - v.paid).toFixed(2)}</td><td className="p-2">{v.assessed ? `${Math.round((v.paid / v.assessed) * 100)}%` : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {byProgram.size === 0 && <p className="p-3 text-sm text-muted-foreground">No assessments.</p>}
    </div>
  );
}

async function AgingTab() {
  const { getReceivablesAging } = await import("@/lib/finance/receivables");
  const aging = await getReceivablesAging();
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      {aging.buckets.map((b) => (
        <div key={b.label} className="rounded-md border p-4">
          <p className="text-sm text-muted-foreground">{b.label}</p>
          <p className="text-xl font-semibold">{b.amount}</p>
          <p className="text-xs text-muted-foreground">{b.count} assessment(s)</p>
        </div>
      ))}
    </div>
  );
}

async function DiscountUtilTab() {
  const rows = await db.studentDiscount.groupBy({ by: ["discountId", "status"], _count: { _all: true } });
  const discounts = await db.discount.findMany({ select: { id: true, code: true, name: true, type: true, value: true } });
  const nameById = new Map(discounts.map((d) => [d.id, `${d.code} — ${d.name}`]));
  return (
    <div className="overflow-auto rounded-md border">
      <table className="w-full text-sm">
        <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Discount</th><th className="p-2">Status</th><th className="p-2">Applications</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b last:border-0"><td className="p-2">{nameById.get(r.discountId) ?? r.discountId}</td><td className="p-2">{r.status}</td><td className="p-2">{r._count._all}</td></tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No discount applications yet.</p>}
    </div>
  );
}

async function ScholarshipSummaryTab() {
  const grants = await db.scholarshipGrant.findMany({ include: { scholarship: { select: { sponsor: true, code: true } } } });
  const bySponsor = new Map<string, { beneficiaries: Set<string>; disbursed: number; liquidated: number }>();
  for (const g of grants) {
    const e = bySponsor.get(g.scholarship.sponsor) ?? { beneficiaries: new Set<string>(), disbursed: 0, liquidated: 0 };
    if (g.studentId) e.beneficiaries.add(g.studentId);
    e.disbursed += Number((g.disbursedAmount ?? 0).toFixed(2));
    if (g.status === "LIQUIDATED") e.liquidated += Number((g.disbursedAmount ?? 0).toFixed(2));
    bySponsor.set(g.scholarship.sponsor, e);
  }
  return (
    <div className="overflow-auto rounded-md border">
      <table className="w-full text-sm">
        <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Sponsor</th><th className="p-2">Beneficiaries</th><th className="p-2">Disbursed</th><th className="p-2">Liquidated</th><th className="p-2">Outstanding liquidation</th></tr></thead>
        <tbody>
          {[...bySponsor.entries()].map(([sponsor, v]) => (
            <tr key={sponsor} className="border-b last:border-0">
              <td className="p-2">{sponsor}</td><td className="p-2">{v.beneficiaries.size}</td><td className="p-2">{v.disbursed.toFixed(2)}</td>
              <td className="p-2">{v.liquidated.toFixed(2)}</td><td className="p-2">{(v.disbursed - v.liquidated).toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {bySponsor.size === 0 && <p className="p-3 text-sm text-muted-foreground">No grants.</p>}
    </div>
  );
}

async function TesTab({ termId }: { termId?: string }) {
  const term = termId ? await db.term.findUnique({ where: { id: termId } }) : null;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        TES liquidation for AY {term?.academicYear ?? "—"} — institution-agnostic payload; map columns to the current CHED template at upload time.
        Tax hook: withholding/VAT summaries are institution-specific and intentionally not computed (export raw payment data from the Payments tab).
      </p>
      <ChedExportButtons academicYear={term?.academicYear} />
    </div>
  );
}

async function Ra10931Tab() {
  const { generateRA10931Report } = RA10931;
  const ay = `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`;
  const report = await generateRA10931Report(ay).catch(() => null);
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        Institution type: <strong>{process.env.INSTITUTION_TYPE ?? "PRIVATE"}</strong> (set INSTITUTION_TYPE=SUC|LUC to auto-zero tuition for FHE beneficiaries at assessment).
      </p>
      {report && (
        <div className="overflow-auto rounded-md border">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Program</th><th className="p-2">Beneficiaries</th><th className="p-2">Tuition covered</th><th className="p-2">Fees covered</th></tr></thead>
            <tbody>
              {report.rows.map((r) => (
                <tr key={r.program} className="border-b last:border-0"><td className="p-2">{r.program}</td><td className="p-2">{r.beneficiaries}</td><td className="p-2">{r.tuitionCovered}</td><td className="p-2">{r.feesCovered}</td></tr>
              ))}
            </tbody>
          </table>
          {report.rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No CHED beneficiaries for AY {ay}.</p>}
        </div>
      )}
    </div>
  );
}

async function ConductSummaryTab() {
  const incidents = await db.disciplinaryIncident.groupBy({ by: ["category", "severity", "status"], _count: { _all: true } });
  const cases = await db.disciplinaryCase.findMany({ where: { resolvedAt: { not: null } }, select: { createdAt: true, resolvedAt: true } });
  const avgDays = cases.length
    ? cases.reduce((s, c) => s + (c.resolvedAt!.getTime() - c.createdAt.getTime()) / 86400000, 0) / cases.length
    : null;
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = [
    "category,severity,status,count",
    ...incidents.map((r) => [r.category, r.severity, r.status, r._count._all].map(esc).join(",")),
  ].join("\n");
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="conduct-summary.csv">Export CSV</a>
      <p className="text-sm text-muted-foreground">Average resolution time: {avgDays === null ? "—" : `${avgDays.toFixed(1)} days`} ({cases.length} resolved cases)</p>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Category</th><th className="p-2">Severity</th><th className="p-2">Status</th><th className="p-2">Count</th></tr></thead>
          <tbody>
            {incidents.map((r, i) => (
              <tr key={i} className="border-b last:border-0"><td className="p-2">{r.category}</td><td className="p-2">{r.severity}</td><td className="p-2">{r.status}</td><td className="p-2">{r._count._all}</td></tr>
            ))}
          </tbody>
        </table>
        {incidents.length === 0 && <p className="p-3 text-sm text-muted-foreground">No incidents recorded.</p>}
      </div>
    </div>
  );
}

async function AttendanceComplianceTab({ termId }: { termId?: string }) {
  const { effectiveMinAttendance } = await import("@/lib/attendance/defaults");
  const { summarizeAttendance } = await import("@/lib/attendance/compliance");
  const term = termId ? await db.term.findUnique({ where: { id: termId } }) : await db.term.findFirst({ where: { active: true } });
  if (!term) return <p className="text-sm text-muted-foreground">No term selected/active.</p>;
  const sections = await db.section.findMany({
    where: { termId: term.id },
    include: { subject: true, enrollments: { where: { softDeleted: false }, select: { studentId: true, student: { select: { studentId: true, lastName: true } } } } },
  });
  const rows: { section: string; student: string; percent: number | null; minimum: number | null; compliant: boolean | null }[] = [];
  for (const s of sections) {
    const minimum = effectiveMinAttendance(s.subject);
    if (minimum === null) continue;
    const records = await db.attendanceRecord.findMany({ where: { session: { sectionId: s.id, deletedAt: null } }, select: { studentId: true, status: true } });
    for (const e of s.enrollments) {
      const counts = summarizeAttendance(records.filter((r) => r.studentId === e.studentId).map((r) => r.status));
      rows.push({
        section: `${s.subject.code} ${s.sectionCode}`,
        student: `${e.student.lastName} (${e.student.studentId})`,
        percent: counts.percent,
        minimum,
        compliant: counts.percent === null ? null : counts.percent >= minimum,
      });
    }
  }
  const below = rows.filter((r) => r.compliant === false);
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">{below.length} student(s) below minimum attendance in {term.code}; {rows.length} monitored.</p>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Section</th><th className="p-2">Student</th><th className="p-2">%</th><th className="p-2">Minimum</th><th className="p-2">Status</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b last:border-0"><td className="p-2">{r.section}</td><td className="p-2">{r.student}</td><td className="p-2">{r.percent === null ? "—" : `${r.percent}%`}</td><td className="p-2">{r.minimum}%</td><td className="p-2">{r.compliant === null ? "—" : r.compliant ? "compliant" : "BELOW"}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

async function EvalRollupTab() {
  const period = await db.facultyEvaluationPeriod.findFirst({ orderBy: { opensAt: "desc" } });
  if (!period) return <p className="text-sm text-muted-foreground">No evaluation periods yet.</p>;
  const { getDepartmentEvaluationRollup } = await import("@/lib/evaluation/actions");
  const rollup = await getDepartmentEvaluationRollup(period.id).catch(() => null);
  const rows = rollup?.ok ? (rollup.data as { name: string; department: string; average: number; responseCount: number }[]) : [];
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">Latest period ({period.opensAt.toISOString().slice(0, 10)} → {period.closesAt.toISOString().slice(0, 10)}) — anonymous averages only.</p>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Faculty</th><th className="p-2">Department</th><th className="p-2">Average</th><th className="p-2">Responses</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} className="border-b last:border-0"><td className="p-2">{r.name}</td><td className="p-2">{r.department}</td><td className="p-2">{r.average.toFixed(2)}</td><td className="p-2">{r.responseCount}</td></tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No responses yet.</p>}
      </div>
    </div>
  );
}

async function WarningsTab() {
  const alerts = await db.earlyWarningAlert.groupBy({ by: ["category", "severity"], where: { resolvedAt: null }, _count: { _all: true } });
  const interventions = await db.interventionRecord.count();
  const resolved = await db.earlyWarningAlert.count({ where: { resolvedAt: { not: null } } });
  const resolvedRows = await db.earlyWarningAlert.findMany({ where: { resolvedAt: { not: null } }, select: { raisedAt: true, resolvedAt: true } });
  const avgDays = resolvedRows.length
    ? resolvedRows.reduce((s, r) => s + (r.resolvedAt!.getTime() - r.raisedAt.getTime()) / 86400000, 0) / resolvedRows.length
    : null;
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        {resolved} resolved (avg {avgDays === null ? "—" : `${avgDays.toFixed(1)}d`}) · {interventions} interventions logged · cached on mutations.
      </p>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Category</th><th className="p-2">Severity</th><th className="p-2">Open</th></tr></thead>
          <tbody>
            {alerts.map((r, i) => (
              <tr key={i} className="border-b last:border-0"><td className="p-2">{r.category.replace(/_/g, " ")}</td><td className="p-2">{r.severity}</td><td className="p-2">{r._count._all}</td></tr>
            ))}
          </tbody>
        </table>
        {alerts.length === 0 && <p className="p-3 text-sm text-muted-foreground">No open alerts.</p>}
      </div>
    </div>
  );
}

async function ApiUsageTab() {
  const rows = await db.apiRequestLog.groupBy({ by: ["clientId", "path"], _count: { _all: true } });
  const errors = await db.apiRequestLog.groupBy({ by: ["clientId"], where: { statusCode: { gte: 400 } }, _count: { _all: true } });
  const errByClient = new Map(errors.map((e) => [e.clientId, e._count._all]));
  const clients = await db.apiClient.findMany({ select: { id: true, name: true, clientId: true } });
  const nameById = new Map(clients.map((c) => [c.id, `${c.name} (${c.clientId})`]));
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = [
    "client,path,requests,errors",
    ...rows.map((r) => [nameById.get(r.clientId) ?? r.clientId, r.path, r._count._all, errByClient.get(r.clientId) ?? 0].map(esc).join(",")),
  ].join("\n");
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="api-usage.csv">Export CSV</a>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Client</th><th className="p-2">Path</th><th className="p-2">Requests</th><th className="p-2">Errors</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b last:border-0"><td className="p-2">{nameById.get(r.clientId) ?? r.clientId}</td><td className="p-2">{r.path}</td><td className="p-2">{r._count._all}</td><td className="p-2">{errByClient.get(r.clientId) ?? 0}</td></tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No API requests logged yet.</p>}
      </div>
    </div>
  );
}

async function AccredEvidenceTab() {
  const rows = await db.accreditationEvidence.findMany({
    where: { isArchived: false },
    orderBy: { uploadedAt: "desc" },
    take: 500,
    include: { cycleRequirement: { include: { requirement: { select: { code: true } }, cycle: { select: { cycleLabel: true } } } } },
  });
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = [
    "cycle,requirement,title,sourceType,version,uploadedAt",
    ...rows.map((r) => [r.cycleRequirement.cycle.cycleLabel, r.cycleRequirement.requirement.code, r.title, r.sourceType, r.version, r.uploadedAt.toISOString()].map(esc).join(",")),
  ].join("\n");
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="accreditation-evidence.csv">Export CSV</a>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Cycle</th><th className="p-2">Requirement</th><th className="p-2">Title</th><th className="p-2">Source</th><th className="p-2">Version</th></tr></thead>
          <tbody>
            {rows.slice(0, 100).map((r) => (
              <tr key={r.id} className="border-b last:border-0"><td className="p-2">{r.cycleRequirement.cycle.cycleLabel}</td><td className="p-2">{r.cycleRequirement.requirement.code}</td><td className="p-2">{r.title}</td><td className="p-2">{r.sourceType}</td><td className="p-2">v{r.version}</td></tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No evidence.</p>}
      </div>
    </div>
  );
}

async function ProgramReviewsTab() {
  const rows = await db.programReview.findMany({ orderBy: { createdAt: "desc" }, take: 500 });
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = [
    "program,reviewType,academicYear,status,leadReviewerId,recommendations,completedAt",
    ...rows.map((r) => [r.program, r.reviewType, r.academicYear, r.status, r.leadReviewerId ?? "", ((r.recommendationsJson as unknown[]) ?? []).length, r.completedAt?.toISOString() ?? ""].map(esc).join(",")),
  ].join("\n");
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="program-reviews.csv">Export CSV</a>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Program</th><th className="p-2">Type</th><th className="p-2">AY</th><th className="p-2">Status</th><th className="p-2">Recs</th></tr></thead>
          <tbody>
            {rows.slice(0, 100).map((r) => (
              <tr key={r.id} className="border-b last:border-0"><td className="p-2">{r.program}</td><td className="p-2">{r.reviewType}</td><td className="p-2">{r.academicYear}</td><td className="p-2">{r.status}</td><td className="p-2">{((r.recommendationsJson as unknown[]) ?? []).length}</td></tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No program reviews.</p>}
      </div>
    </div>
  );
}

async function CurriculumRevsTab() {
  const rows = await db.curriculumRevision.findMany({ orderBy: { initiatedAt: "desc" }, take: 500 });
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = [
    "revisionCode,program,status,effectiveFrom,cmoNumber,initiatedAt",
    ...rows.map((r) => [r.revisionCode, r.program, r.status, r.effectiveFrom?.toISOString() ?? "", String((r.cmoMetaJson as { cmoNumber?: string } | null)?.cmoNumber ?? ""), r.initiatedAt.toISOString()].map(esc).join(",")),
  ].join("\n");
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="curriculum-revisions.csv">Export CSV</a>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Code</th><th className="p-2">Program</th><th className="p-2">Status</th><th className="p-2">Effective</th></tr></thead>
          <tbody>
            {rows.slice(0, 100).map((r) => (
              <tr key={r.id} className="border-b last:border-0"><td className="p-2 font-mono">{r.revisionCode}</td><td className="p-2">{r.program}</td><td className="p-2">{r.status}</td><td className="p-2">{r.effectiveFrom?.toISOString().slice(0, 10) ?? "—"}</td></tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No revisions.</p>}
      </div>
    </div>
  );
}

async function CICyclesTab() {
  const rows = await db.continuousImprovementCycle.findMany({ orderBy: { startedAt: "desc" }, take: 500 });
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = [
    "program,academicYear,status,outcomeCode,attainmentDelta,completedAt",
    ...rows.map((r) => [r.program, r.academicYear, r.cycleStatus, r.linkedOutcomeCode ?? "", String((r.checkJson as { outcomeAttainmentDelta?: number } | null)?.outcomeAttainmentDelta ?? ""), r.completedAt?.toISOString() ?? ""].map(esc).join(",")),
  ].join("\n");
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="ci-cycles.csv">Export CSV</a>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Program</th><th className="p-2">AY</th><th className="p-2">Stage</th><th className="p-2">Outcome</th><th className="p-2">Δ attainment</th></tr></thead>
          <tbody>
            {rows.slice(0, 100).map((r) => (
              <tr key={r.id} className="border-b last:border-0"><td className="p-2">{r.program}</td><td className="p-2">{r.academicYear}</td><td className="p-2">{r.cycleStatus}</td><td className="p-2">{r.linkedOutcomeCode ?? "—"}</td><td className="p-2">{String((r.checkJson as { outcomeAttainmentDelta?: number } | null)?.outcomeAttainmentDelta ?? "—")}</td></tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No CI cycles.</p>}
      </div>
    </div>
  );
}

async function WarehouseLogTab() {
  const rows = await db.warehouseRefreshLog.findMany({ orderBy: { refreshedAt: "desc" }, take: 500 });
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = [
    "viewName,status,durationMs,rowsWritten,refreshedAt,triggeredBy",
    ...rows.map((r) => [r.viewName, r.status, r.durationMs, r.rowsWritten, r.refreshedAt.toISOString(), r.triggeredBy].map(esc).join(",")),
  ].join("\n");
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="warehouse-refresh-log.csv">Export CSV</a>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">View</th><th className="p-2">Status</th><th className="p-2">Duration</th><th className="p-2">Rows</th><th className="p-2">Refreshed</th></tr></thead>
          <tbody>
            {rows.slice(0, 100).map((r) => (
              <tr key={r.id} className="border-b last:border-0"><td className="p-2 font-mono">{r.viewName}</td><td className="p-2">{r.status}</td><td className="p-2">{r.durationMs}ms</td><td className="p-2">{r.rowsWritten}</td><td className="p-2">{r.refreshedAt.toISOString().slice(0, 16).replace("T", " ")}</td></tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No refreshes yet — run the warehouse cron or Refresh from Datasets.</p>}
      </div>
    </div>
  );
}

const escCsv = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

async function LibraryUtilTab() {
  const byMonth = await db.libraryBorrowing.groupBy({ by: ["borrowedAt"], _count: { _all: true } }).catch(() => []);
  const months = new Map<string, number>();
  for (const r of byMonth) {
    const key = r.borrowedAt.toISOString().slice(0, 7);
    months.set(key, (months.get(key) ?? 0) + r._count._all);
  }
  const byCat = await db.libraryBorrowing.groupBy({ by: ["copyId"], _count: { _all: true } }).catch(() => []);
  const overdue = await db.libraryBorrowing.count({ where: { status: "OVERDUE" } }).catch(() => 0);
  const active = await db.libraryBorrowing.count({ where: { status: { in: ["ACTIVE", "OVERDUE"] } } }).catch(() => 0);
  const fines = await db.libraryFine.groupBy({ by: ["status"], _sum: { amount: true }, _count: { _all: true } }).catch(() => []);
  const paidSum = Number(fines.find((f) => f.status === "PAID")?._sum.amount ?? 0);
  const assessedSum = Number(fines.reduce((s, f) => s + Number(f._sum.amount ?? 0), 0));
  const csv = ["month,checkouts", ...[...months.entries()].sort().map(([m, n]) => `${m},${n}`)].join("\n");
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="library-utilization.csv">Export CSV</a>
      <p className="text-sm text-muted-foreground">Top copies by borrowings: {byCat.length} distinct copies circulated · Overdue rate: {active ? `${Math.round((overdue / active) * 100)}%` : "—"} · Fine collection: {assessedSum ? `${Math.round((paidSum / assessedSum) * 100)}%` : "—"}</p>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Month</th><th className="p-2">Checkouts</th></tr></thead>
          <tbody>{[...months.entries()].sort().map(([m, n]) => <tr key={m} className="border-b last:border-0"><td className="p-2">{m}</td><td className="p-2">{n}</td></tr>)}</tbody>
        </table>
        {months.size === 0 && <p className="p-3 text-sm text-muted-foreground">No checkouts.</p>}
      </div>
    </div>
  );
}

async function HealthStatsTab() {
  // AGGREGATE ONLY (spec rule): group counts only — no per-student medical fields ever leave this query.
  const byType = await db.healthConsultation.groupBy({ by: ["consultationType"], _count: { _all: true } }).catch(() => []);
  const byUrgency = await db.healthReferral.groupBy({ by: ["urgency"], _count: { _all: true } }).catch(() => []);
  const totalStudents = await db.student.count({ where: { softDeleted: false } }).catch(() => 0);
  const withRecords = await db.healthRecord.count().catch(() => 0);
  const coverage = totalStudents ? Math.round((withRecords / totalStudents) * 100) : 0;
  const csv = [
    "dimension,category,count",
    ...byType.map((r) => `consultation,${r.consultationType},${r._count._all}`),
    ...byUrgency.map((r) => `referral_urgency,${r.urgency},${r._count._all}`),
  ].join("\n");
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="health-statistics.csv">Export CSV</a>
      <p className="text-sm text-muted-foreground">Health-record coverage: {coverage}% ({withRecords}/{totalStudents} students). Aggregates only — individual medical data is never reported here.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="overflow-auto rounded-md border">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Consultation type</th><th className="p-2">Count</th></tr></thead>
            <tbody>{byType.map((r) => <tr key={r.consultationType} className="border-b last:border-0"><td className="p-2">{r.consultationType}</td><td className="p-2">{r._count._all}</td></tr>)}</tbody>
          </table>
        </div>
        <div className="overflow-auto rounded-md border">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Referral urgency</th><th className="p-2">Count</th></tr></thead>
            <tbody>{byUrgency.map((r) => <tr key={r.urgency} className="border-b last:border-0"><td className="p-2">{r.urgency}</td><td className="p-2">{r._count._all}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

async function DormOccupancyTab() {
  const dorms = await db.dormitory.findMany({ include: { rooms: { select: { currentOccupancy: true, capacity: true } } } }).catch(() => []);
  const billings = await db.dormitoryBilling.groupBy({ by: ["status"], _count: { _all: true }, _sum: { amount: true } }).catch(() => []);
  const overduePct = (() => {
    const total = billings.reduce((s, b) => s + b._count._all, 0);
    const overdue = billings.filter((b) => b.status === "OVERDUE" || b.status === "PENDING").reduce((s, b) => s + b._count._all, 0);
    return total ? Math.round((overdue / total) * 100) : 0;
  })();
  const csv = ["dormitory,occupancy,capacity,rate_pct", ...dorms.map((d) => [d.name, d.currentOccupancy, d.capacity, d.capacity ? Math.round((d.currentOccupancy / d.capacity) * 100) : 0].map(escCsv).join(","))].join("\n");
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="dormitory-occupancy.csv">Export CSV</a>
      <p className="text-sm text-muted-foreground">Overdue/unpaid billing share: {overduePct}%</p>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Dormitory</th><th className="p-2">Occupancy</th><th className="p-2">Rate</th></tr></thead>
          <tbody>
            {dorms.map((d) => (
              <tr key={d.id} className="border-b last:border-0"><td className="p-2">{d.name}</td><td className="p-2">{d.currentOccupancy}/{d.capacity}</td><td className="p-2">{d.capacity ? `${Math.round((d.currentOccupancy / d.capacity) * 100)}%` : "—"}</td></tr>
            ))}
          </tbody>
        </table>
        {dorms.length === 0 && <p className="p-3 text-sm text-muted-foreground">No dormitories.</p>}
      </div>
    </div>
  );
}

async function CareerPlacementTab() {
  const graduates = await db.student.findMany({
    where: { status: "GRADUATED", softDeleted: false },
    select: { id: true, program: true },
  }).catch(() => []);
  const placements = await db.placementRecord.findMany({
    select: { studentId: true, startDate: true },
  }).catch(() => []);
  const byStudent = new Map<string, Date>();
  for (const p of placements) {
    const cur = byStudent.get(p.studentId);
    if (!cur || p.startDate < cur) byStudent.set(p.studentId, p.startDate);
  }
  const alumni = await db.alumniRecord.findMany({ select: { studentId: true, graduatedAt: true } }).catch(() => []);
  const gradDate = new Map(alumni.map((a) => [a.studentId, a.graduatedAt]));
  const buckets = { within6: 0, within12: 0, within18: 0, later: 0, unplaced: 0 };
  for (const g of graduates) {
    const start = byStudent.get(g.id);
    const grad = gradDate.get(g.id);
    if (!start || !grad) { buckets.unplaced++; continue; }
    const months = (start.getTime() - grad.getTime()) / (30 * 86400000);
    if (months <= 6) buckets.within6++;
    else if (months <= 12) buckets.within12++;
    else if (months <= 18) buckets.within18++;
    else buckets.later++;
  }
  const csv = ["window,graduates_placed", `within_6_months,${buckets.within6}`, `within_12_months,${buckets.within6 + buckets.within12}`, `within_18_months,${buckets.within6 + buckets.within12 + buckets.within18}`, `later,${buckets.later}`, `unplaced,${buckets.unplaced}`].join("\n");
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="career-placement.csv">Export CSV</a>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Window</th><th className="p-2">Graduates placed</th></tr></thead>
          <tbody>
            <tr className="border-b"><td className="p-2">Within 6 months</td><td className="p-2">{buckets.within6}</td></tr>
            <tr className="border-b"><td className="p-2">Within 12 months (cumulative)</td><td className="p-2">{buckets.within6 + buckets.within12}</td></tr>
            <tr className="border-b"><td className="p-2">Within 18 months (cumulative)</td><td className="p-2">{buckets.within6 + buckets.within12 + buckets.within18}</td></tr>
            <tr className="border-b"><td className="p-2">Later</td><td className="p-2">{buckets.later}</td></tr>
            <tr><td className="p-2">Unplaced (total graduates {graduates.length})</td><td className="p-2">{buckets.unplaced}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

async function OrgParticipationTab() {
  const [activeOrgs, memberships, eventsHeld] = await Promise.all([
    db.studentOrg.count({ where: { status: "RECOGNIZED" } }).catch(() => 0),
    db.orgMembership.count({ where: { status: "ACTIVE", leftAt: null } }).catch(() => 0),
    db.orgEvent.count({ where: { status: "COMPLETED" } }).catch(() => 0),
  ]);
  const students = await db.student.count({ where: { softDeleted: false } }).catch(() => 0);
  const avgUnits = students ? Math.round((memberships / students) * 100) / 100 : 0;
  const csv = ["metric,value", `active_orgs,${activeOrgs}`, `total_memberships,${memberships}`, `events_held,${eventsHeld}`, `avg_memberships_per_student,${avgUnits}`].join("\n");
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="org-participation.csv">Export CSV</a>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <tbody>
            <tr className="border-b"><td className="p-2">Recognized orgs</td><td className="p-2">{activeOrgs}</td></tr>
            <tr className="border-b"><td className="p-2">Active memberships</td><td className="p-2">{memberships}</td></tr>
            <tr className="border-b"><td className="p-2">Events held</td><td className="p-2">{eventsHeld}</td></tr>
            <tr><td className="p-2">Avg memberships per student</td><td className="p-2">{avgUnits}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

async function AthleticEligibilityTab() {
  const grouped = await db.teamMembership.groupBy({ by: ["eligibilityStatus"], where: { leftAt: null }, _count: { _all: true } }).catch(() => []);
  const members = await db.teamMembership.findMany({
    where: { leftAt: null, eligibilityStatus: "INELIGIBLE" },
    select: { eligibilityReasonsJson: true },
    take: 500,
  }).catch(() => []);
  const reasonCounts = new Map<string, number>();
  for (const m of members) {
    for (const r of (m.eligibilityReasonsJson as { code: string }[] | null) ?? []) {
      reasonCounts.set(r.code, (reasonCounts.get(r.code) ?? 0) + 1);
    }
  }
  const total = grouped.reduce((s, g) => s + g._count._all, 0);
  const csv = ["status,count", ...grouped.map((g) => `${g.eligibilityStatus},${g._count._all}`), ...[...reasonCounts.entries()].map(([k, v]) => `reason:${k},${v}`)].join("\n");
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="athletic-eligibility.csv">Export CSV</a>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Eligibility status ({total} athletes)</th><th className="p-2">Count</th></tr></thead>
          <tbody>
            {grouped.map((g) => <tr key={g.eligibilityStatus} className="border-b last:border-0"><td className="p-2">{g.eligibilityStatus}</td><td className="p-2">{g._count._all}</td></tr>)}
          </tbody>
        </table>
        {reasonCounts.size > 0 && <p className="p-3 text-sm">Ineligibility reasons: {[...reasonCounts.entries()].map(([k, v]) => `${k} ×${v}`).join(" · ")}</p>}
      </div>
    </div>
  );
}

async function OjtComplianceTab() {
  const programs = await db.ojtProgram.findMany({ include: { _count: { select: { placements: true } } } }).catch(() => []);
  const rows = [];
  for (const p of programs) {
    const placements = await db.ojtPlacement.findMany({
      where: { ojtProgramId: p.id },
      select: { completedHours: true, expectedHours: true, status: true, companyId: true },
    }).catch(() => []);
    const completed = placements.filter((x) => x.status === "COMPLETED").length;
    const companies = new Set(placements.map((x) => x.companyId)).size;
    const avgHours = placements.length ? Math.round(placements.reduce((s, x) => s + x.completedHours, 0) / placements.length) : 0;
    rows.push({ program: p.program, code: p.code, placed: placements.length, completed, companies, avgHours, completionRate: placements.length ? Math.round((completed / placements.length) * 100) : 0 });
  }
  const evals = await db.ojtEvaluation.aggregate({ _avg: { overallRating: true } }).catch(() => null);
  const visits = await db.ojtSiteVisit.count().catch(() => 0);
  const csv = ["program,code,placed,completed,completion_rate_pct,companies,avg_hours", ...rows.map((r) => [r.program, r.code, r.placed, r.completed, r.completionRate, r.companies, r.avgHours].map(escCsv).join(","))].join("\n");
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="ojt-compliance.csv">Export CSV</a>
      <p className="text-sm text-muted-foreground">Average evaluation rating: {evals?._avg.overallRating?.toFixed(2) ?? "—"} · Site visits recorded: {visits}</p>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Program</th><th className="p-2">Placed</th><th className="p-2">Completed</th><th className="p-2">Rate</th><th className="p-2">Companies</th><th className="p-2">Avg hours</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.code} className="border-b last:border-0"><td className="p-2">{r.program} ({r.code})</td><td className="p-2">{r.placed}</td><td className="p-2">{r.completed}</td><td className="p-2">{r.completionRate}%</td><td className="p-2">{r.companies}</td><td className="p-2">{r.avgHours}</td></tr>)}</tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No OJT programs.</p>}
      </div>
    </div>
  );
}

async function GradStudiesTab() {
  const programs = await db.graduateProgram.findMany({ select: { code: true, name: true } }).catch(() => []);
  const rows = [];
  for (const p of programs) {
    const students = await db.graduateStudent.findMany({
      where: { graduateProgram: { code: p.code } },
      select: { thesisStage: true, createdAt: true, publications: { select: { id: true } } },
    }).catch(() => []);
    const stages = new Map<string, number>();
    for (const s of students) stages.set(s.thesisStage, (stages.get(s.thesisStage) ?? 0) + 1);
    rows.push({ code: p.code, name: p.name, enrolled: students.length, completed: stages.get("COMPLETED") ?? 0, publications: students.reduce((s, x) => s + x.publications.length, 0) });
  }
  const compPass = await db.graduateStudent.count({ where: { comprehensiveExamStatus: "PASSED" } }).catch(() => 0);
  const compTotal = await db.graduateStudent.count({ where: { comprehensiveExamStatus: { not: "NOT_TAKEN" } } }).catch(() => 0);
  const csv = ["program,enrolled,completed,publications", ...rows.map((r) => [r.code, r.enrolled, r.completed, r.publications].map(escCsv).join(","))].join("\n");
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="graduate-studies.csv">Export CSV</a>
      <p className="text-sm text-muted-foreground">Comprehensive exam pass rate: {compTotal ? `${Math.round((compPass / compTotal) * 100)}% (${compPass}/${compTotal})` : "—"}</p>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Program</th><th className="p-2">Enrolled</th><th className="p-2">Thesis completed</th><th className="p-2">Publications</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.code} className="border-b last:border-0"><td className="p-2">{r.code} — {r.name}</td><td className="p-2">{r.enrolled}</td><td className="p-2">{r.completed}</td><td className="p-2">{r.publications}</td></tr>)}</tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No graduate programs.</p>}
      </div>
    </div>
  );
}

async function CredIssuanceTab() {
  const defs = await db.credentialDefinition.findMany({ include: { _count: { select: { issuedCredentials: true } } } }).catch(() => []);
  const rows = [];
  for (const d of defs) {
    const revoked = await db.issuedCredential.count({ where: { credentialDefinitionId: d.id, revokedAt: { not: null } } }).catch(() => 0);
    rows.push({ code: d.code, name: d.name, issued: d._count.issuedCredentials, revoked });
  }
  const csv = ["code,name,issued,revoked", ...rows.map((r) => [r.code, r.name, r.issued, r.revoked].map(escCsv).join(","))].join("\n");
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="micro-credentials.csv">Export CSV</a>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Code</th><th className="p-2">Name</th><th className="p-2">Issued</th><th className="p-2">Revoked</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.code} className="border-b last:border-0"><td className="p-2 font-mono">{r.code}</td><td className="p-2">{r.name}</td><td className="p-2">{r.issued}</td><td className="p-2">{r.revoked}</td></tr>)}</tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No credential definitions.</p>}
      </div>
    </div>
  );
}

async function AlumniEngagementTab() {
  const total = await db.alumniRecord.count().catch(() => 0);
  const engaged = await db.alumniRecord.count({ where: { engagementScore: { gte: 50 } } }).catch(() => 0);
  const giving = await db.donation.aggregate({ _sum: { amount: true }, _count: { _all: true } }).catch(() => null);
  const campaigns = await db.givingCampaign.findMany({ select: { code: true, raisedAmount: true, goalAmount: true } }).catch(() => []);
  const mentorships = await db.alumniMentorship.count().catch(() => 0);
  const chapters = await db.alumniChapter.count().catch(() => 0);
  const eventAttendance = await db.alumniEventRegistration.count({ where: { attended: true } }).catch(() => 0);
  const csv = ["metric,value", `total_alumni,${total}`, `engaged_score_ge_50,${engaged}`, `total_giving_php,${Number(giving?._sum.amount ?? 0).toFixed(2)}`, `donations,${giving?._count._all ?? 0}`, `mentorships,${mentorships}`, `chapters,${chapters}`, `event_attendance,${eventAttendance}`].join("\n");
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="alumni-engagement.csv">Export CSV</a>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{total}</p><p className="text-sm text-muted-foreground">Total alumni</p></div>
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{engaged} ({total ? Math.round((engaged / total) * 100) : 0}%)</p><p className="text-sm text-muted-foreground">Engaged (score ≥ 50)</p></div>
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">₱{Number(giving?._sum.amount ?? 0).toLocaleString()}</p><p className="text-sm text-muted-foreground">Total giving ({giving?._count._all ?? 0} donations)</p></div>
      </div>
      {campaigns.map((c) => <p key={c.code} className="text-sm">{c.code}: ₱{Number(c.raisedAmount).toLocaleString()} raised</p>)}
    </div>
  );
}

async function LmsHealthTab() {
  const integrations = await db.lmsIntegration.findMany({ select: { id: true, name: true, provider: true, syncEnabled: true, lastSyncStatus: true, lastSyncAt: true } }).catch(() => []);
  const rows = [];
  for (const i of integrations) {
    const logs = await db.lmsSyncLog.groupBy({ by: ["status"], where: { lmsIntegrationId: i.id }, _count: { _all: true }, _sum: { recordsProcessed: true, recordsFailed: true } }).catch(() => []);
    const processed = logs.reduce((s, l) => s + (l._sum.recordsProcessed ?? 0), 0);
    const failed = logs.reduce((s, l) => s + (l._sum.recordsFailed ?? 0), 0);
    rows.push({ ...i, processed, failed, successRate: processed + failed ? Math.round((processed / (processed + failed)) * 100) : 0 });
  }
  const csv = ["integration,provider,success_rate_pct,processed,failed", ...rows.map((r) => [r.name, r.provider, r.successRate, r.processed, r.failed].map(escCsv).join(","))].join("\n");
  return (
    <div className="space-y-2">
      <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="lms-health.csv">Export CSV</a>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Integration</th><th className="p-2">Provider</th><th className="p-2">Success rate</th><th className="p-2">Processed / Failed</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id} className="border-b last:border-0"><td className="p-2">{r.name}</td><td className="p-2">{r.provider}</td><td className="p-2">{r.successRate}%</td><td className="p-2">{r.processed} / {r.failed}</td></tr>)}</tbody>
        </table>
        {rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">No LMS integrations.</p>}
      </div>
    </div>
  );
}

async function GraduatesTab({ academicYear }: { academicYear?: string }) {
  const ay = academicYear ?? `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`;
  const payload = await buildGraduateExtract(ay);
  return (
    <div className="space-y-3">
      <GraduatesExport />
      <p className="text-sm text-muted-foreground">{payload.graduates.length} graduate(s) for AY {ay} (status=GRADUATED, AY window Aug–Jul on updatedAt)</p>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground"><th className="p-2">Student</th><th className="p-2">Program</th><th className="p-2">Graduated</th></tr>
          </thead>
          <tbody>
            {payload.graduates.slice(0, 100).map((g, i) => (
              <tr key={i} className="border-b last:border-0">
                <td className="p-2">{g.studentName} ({g.studentNumber})</td><td className="p-2">{g.program}</td><td className="p-2">{g.graduatedAt.slice(0, 10)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function ReportsPage(props: Parameters<typeof ReportsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ReportsPageContent {...props} />
    </Suspense>
  );
}
