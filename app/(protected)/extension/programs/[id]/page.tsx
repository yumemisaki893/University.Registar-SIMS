import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { compareBaselineEndline } from "@/lib/extension/impact";
import { AttendanceMarkForm, BeneficiaryBulkForm, BeneficiaryForm, ExtensionActivityActions, ExtensionActivityForm, ExtensionWorkflowButtons, ImpactAssessmentForm } from "@/components/research/forms2";

async function ExtensionProgramDetailPageContent({ params }: PageProps<"/extension/programs/[id]">) {
  await requireRole("EXTENSION_DIRECTOR", "ADMIN", "DEPARTMENT_HEAD", "FACULTY", "ICT_SENIOR");
  const { id } = await params;
  const [program, comparison] = await Promise.all([
    prisma.extensionProgram.findUnique({ where: { id }, include: { activities: { orderBy: { scheduledAt: "asc" }, include: { attendances: { select: { beneficiaryId: true, attended: true } } } }, beneficiaries: { orderBy: { lastName: "asc" }, take: 200 }, impactAssessments: { orderBy: { assessmentDate: "desc" } } } }).catch(() => null),
    compareBaselineEndline(id).catch(() => null),
  ]);
  if (!program) return <p className="text-sm text-destructive">Program not found.</p>;
  const beneficiaryLabels = program.beneficiaries.map((b) => ({ id: b.id, label: `${b.lastName}, ${b.firstName}` }));
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{program.name}</h1>
        <Badge variant="outline">{program.code}</Badge>
        <Badge>{String(program.status).replace(/_/g, " ")}</Badge>
        <ExtensionWorkflowButtons programId={program.id} status={String(program.status)} />
      </div>
      <div className="rounded-md border p-4 text-sm">
        <p>{program.description}</p>
        <p><strong>Target:</strong> {program.targetBeneficiaries ?? "—"} · <strong>Registered:</strong> {program.beneficiaries.length} · <strong>Budget:</strong> {program.budgetAmount ? `₱${Number(program.budgetAmount).toLocaleString()} (${program.budgetSource ?? ""})` : "—"}</p>
        {program.impactSummary && <p className="text-muted-foreground">Impact summary: {program.impactSummary}</p>}
        {comparison && (
          <div className="mt-2">
            <p><strong>Baseline vs endline:</strong> {comparison.beneficiaries} beneficiaries · {comparison.attendance.totalAttendance} attendances across {comparison.attendance.activities} activities{comparison.attendance.avgSatisfaction ? ` · avg satisfaction ${comparison.attendance.avgSatisfaction}` : ""}</p>
            {comparison.indicators.map((i) => <p key={i.key} className="text-muted-foreground">{i.key}: {i.baselineMean ?? "—"} → {i.endlineMean ?? "—"} ({i.pctChange !== null ? `${i.pctChange}%` : "n/a"}, n={i.n})</p>)}
          </div>
        )}
      </div>
      <h2 className="font-semibold">Activities</h2>
      <ExtensionActivityForm programId={program.id} />
      <div className="space-y-2">
        {program.activities.map((a) => (
          <div key={a.id} className="space-y-1 rounded-md border p-3 text-sm">
            <p className="flex flex-wrap items-center gap-2"><span className="font-medium">{a.title}</span><Badge variant="outline">{String(a.activityType).replace(/_/g, " ")}</Badge><Badge>{String(a.status).replace(/_/g, " ")}</Badge><span className="text-muted-foreground">{a.scheduledAt.toISOString().slice(0, 16).replace("T", " ")}{a.venue ? ` · ${a.venue}` : ""} · {a.attendances.filter((x) => x.attended).length} attended</span></p>
            <ExtensionActivityActions activityId={a.id} />
            <AttendanceMarkForm activityId={a.id} beneficiaries={beneficiaryLabels} />
          </div>
        ))}
      </div>
      <h2 className="font-semibold">Beneficiaries (masked list — full records are read-logged)</h2>
      <BeneficiaryForm programId={program.id} />
      <BeneficiaryBulkForm programId={program.id} />
      <div className="space-y-1">
        {program.beneficiaries.map((b) => (
          <p key={b.id} className="rounded-md border p-2 text-sm">{b.lastName.slice(0, 1)}., {b.firstName.slice(0, 1)}. <span className="text-muted-foreground">{b.city ?? ""} {b.province ?? ""} · {b.region}{b.isIP ? " · IP" : ""}{b.isPWD ? " · PWD" : ""}{b.isSeniorCitizen ? " · Senior" : ""}{b.is4Ps ? " · 4Ps" : ""}</span></p>
        ))}
      </div>
      <h2 className="font-semibold">Impact assessments</h2>
      <ImpactAssessmentForm programId={program.id} />
      <div className="space-y-1 text-sm">
        {program.impactAssessments.map((ia) => <p key={ia.id} className="rounded-md border p-2">{String(ia.assessmentType).replace(/_/g, " ")} · {ia.assessmentDate.toISOString().slice(0, 10)} · {ia.assessorName} · sample {ia.sampleSize ?? "—"}</p>)}
      </div>
    </section>
  );
}

export default function ExtensionProgramDetailPage(props: Parameters<typeof ExtensionProgramDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ExtensionProgramDetailPageContent {...props} />
    </Suspense>
  );
}
