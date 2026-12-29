import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { computeDegreeAudit } from "@/lib/degree-audit/fetch";
import { Badge } from "@/components/ui/badge";
import { ClearanceRowActions, GraduationWorkflowActions } from "@/components/graduation/graduation-actions";
import type { ClearanceDepartment, Role } from "@/generated/prisma/client";

const DEPARTMENT_ROLES: Record<ClearanceDepartment, Role[]> = {
  LIBRARY: ["LIBRARY", "ADMIN", "REGISTRAR"],
  FINANCE: ["FINANCE", "ADMIN", "REGISTRAR"],
  DEAN: ["DEAN", "ADMIN", "REGISTRAR"],
  REGISTRAR: ["REGISTRAR", "ADMIN"],
  STUDENT_AFFAIRS: ["ADMIN", "REGISTRAR"],
  ATHLETICS: ["ADMIN", "REGISTRAR"],
  MEDICAL: ["ADMIN", "REGISTRAR"],
  DORMITORY: ["ADMIN", "REGISTRAR"],
  PROPERTY_CUSTODIAN: ["ADMIN", "REGISTRAR"],
  ADVISER: ["ADMIN", "REGISTRAR"],
};

async function GraduationDetailPageContent({ params }: PageProps<"/admin/graduations/[id]">) {
  await requireRole("ADMIN", "REGISTRAR", "DEAN", "FINANCE", "LIBRARY");
  const user = await getCurrentUser();
  const { id } = await params;
  const app = await prisma.graduationApplication.findUnique({
    where: { id },
    include: {
      student: true,
      curriculum: true,
      clearanceItems: { orderBy: { department: "asc" } },
    },
  });
  if (!app) return <p className="text-sm text-destructive">Application not found.</p>;
  const audit = await computeDegreeAudit(app.studentId, app.curriculumId).catch(() => null);
  const canReview = user?.role === "ADMIN" || user?.role === "REGISTRAR";

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{app.student.lastName}, {app.student.firstName} ({app.student.studentId})</h1>
        <Badge>{app.status}</Badge>
        {app.honors && <Badge>{app.honors}</Badge>}
        <span className="text-sm text-muted-foreground">AY {app.academicYear} · {app.degreeTitle ?? app.student.program}</span>
      </div>

      <div className="rounded-md border p-3 text-sm">
        <p className="font-medium">Timeline</p>
        <ul className="mt-1 space-y-0.5 text-muted-foreground">
          <li>Applied {app.appliedAt.toISOString().slice(0, 10)}</li>
          {app.committeeEndorsedAt && <li>Committee endorsed {app.committeeEndorsedAt.toISOString().slice(0, 10)}{app.honors ? ` — ${app.honors}` : ""}</li>}
          {app.registrarApprovedAt && <li>Registrar approved {app.registrarApprovedAt.toISOString().slice(0, 10)}</li>}
          {app.boardApprovedAt && <li>Board approved {app.boardApprovedAt.toISOString().slice(0, 10)}{app.resolutionNumber ? ` (${app.resolutionNumber})` : ""}</li>}
          {app.graduatedAt && <li>Graduated {app.graduatedAt.toISOString().slice(0, 10)}</li>}
          {app.withdrewAt && <li>Withdrawn {app.withdrewAt.toISOString().slice(0, 10)}: {app.withdrawalReason}</li>}
          {app.reviewNote && <li>Review note: {app.reviewNote}</li>}
        </ul>
        {app.diplomaDocumentId && (
          <p className="mt-1">Diploma: <Link className="underline" href="/my-documents">view in documents</Link></p>
        )}
      </div>

      {audit && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Degree audit snapshot ({audit.status})</p>
          <p className="text-muted-foreground">
            {audit.unitsCompleted} units complete · GWA {audit.gwa.toFixed(2)} · residency {audit.residencyMet ? "met" : "not met"}
          </p>
          <ul className="mt-1 space-y-0.5">
            {audit.requirementStates.map((r) => (
              <li key={r.requirementId}><Badge variant={r.state === "SATISFIED" ? "default" : r.state === "PARTIAL" ? "secondary" : "destructive"}>{r.state}</Badge> {r.description} — <span className="text-muted-foreground">{r.detail}</span></li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-md border p-3">
        <h2 className="mb-2 font-semibold">Clearance checklist</h2>
        <div className="space-y-2">
          {app.clearanceItems.map((item) => {
            const canAct = !!user && DEPARTMENT_ROLES[item.department].includes(user.role);
            return (
              <div key={item.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="w-44 font-medium">{item.department.replace(/_/g, " ")}</span>
                <Badge variant={item.status === "CLEARED" ? "default" : item.status === "BLOCKED" ? "destructive" : "secondary"}>{item.status}</Badge>
                <span className="text-muted-foreground">{item.signedOffAt ? item.signedOffAt.toISOString().slice(0, 10) : ""}{item.remarks ? ` · ${item.remarks}` : ""}</span>
                <span className="ml-auto">{item.status === "PENDING" && <ClearanceRowActions applicationId={app.id} department={item.department} canAct={canAct} />}</span>
              </div>
            );
          })}
        </div>
      </div>

      {canReview && <GraduationWorkflowActions applicationId={app.id} status={app.status} />}
      {!canReview && <p className="text-sm text-muted-foreground">Workflow actions are Registrar/Admin actions.</p>}
    </section>
  );
}

export default function GraduationDetailPage(props: Parameters<typeof GraduationDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <GraduationDetailPageContent {...props} />
    </Suspense>
  );
}
