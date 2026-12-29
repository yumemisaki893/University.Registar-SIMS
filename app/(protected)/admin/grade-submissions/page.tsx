import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { accessibleCampusIds, accessibleDepartmentIds, getActiveDeptScopes } from "@/lib/governance/scope";
import { Badge } from "@/components/ui/badge";
import { GradeReviewActions, OverrideGradeForm, TermGradeLockControls } from "@/components/admin/grade-review-actions";

type SnapshotRow = { enrollmentId: string; studentId: string; name: string; previousGrade: string | null; grade: string | null; percent: number | null };

async function GradeSubmissionsPageContent() {
  const actor = await requireRole("ADMIN", "REGISTRAR", "REGISTRAR_DIRECTOR", "DEPARTMENT_REGISTRAR");
  const user = await getCurrentUser();
  // Phase 15: scoped registrars see only their departments/campuses.
  const deptIds = await accessibleDepartmentIds(actor).catch(() => null);
  const campusIds = await accessibleCampusIds(actor).catch(() => null);
  const myScopes = await getActiveDeptScopes(actor.id).catch(() => []);
  const scopeBadge = myScopes.length
    ? (await Promise.all(myScopes.map(async (s) => {
        const d = await prisma.department.findUnique({ where: { id: s.departmentId }, select: { code: true } }).catch(() => null);
        const c = s.campusId ? await prisma.institutionCampus.findUnique({ where: { id: s.campusId }, select: { code: true } }).catch(() => null) : null;
        return `${d?.code ?? "?"}${c ? ` · ${c.code}` : ""}`;
      }))).join(" · ") + " · Registry"
    : null;
  const submissionsAll = await prisma.gradeSubmission.findMany({
    orderBy: { submittedAt: "desc" },
    include: {
      section: { include: { subject: true, term: true } },
    },
  });
  const submissions = submissionsAll.filter((s) => {
    if (deptIds && !(s.section.departmentId && deptIds.has(s.section.departmentId))) return false;
    if (campusIds && !(s.section.campusId && campusIds.has(s.section.campusId))) return false;
    return true;
  });
  const activeTerm = await prisma.term.findFirst({ where: { active: true } });

  const grouped = (["PENDING", "APPROVED", "REJECTED"] as const).map((status) => ({
    status,
    rows: submissions.filter((s) => s.status === status),
  }));

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Grade Submissions</h1>
        {scopeBadge && <Badge variant="outline">{scopeBadge}</Badge>}
        {activeTerm && (
          <span className="ml-auto inline-flex items-center gap-2">
            <span className="text-sm text-muted-foreground">{activeTerm.code}{activeTerm.gradesLocked ? " — grades locked" : ""}</span>
            {user?.role === "ADMIN" && <TermGradeLockControls termId={activeTerm.id} gradesLocked={activeTerm.gradesLocked} />}
          </span>
        )}
      </div>
      {grouped.map(({ status, rows }) => (
        <div key={status} className="space-y-3">
          <h2 className="font-semibold">{status} ({rows.length})</h2>
          {rows.map((sub) => {
            const snapshot = (sub.enrollmentSnapshotJson as unknown as SnapshotRow[]) ?? [];
            return (
              <div key={sub.id} className="rounded-md border p-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium">{sub.section.subject.code} {sub.section.sectionCode} ({sub.section.term.code})</span>
                  <Badge variant={status === "APPROVED" ? "default" : status === "PENDING" ? "secondary" : "destructive"}>{status}</Badge>
                  <span className="text-muted-foreground">submitted {sub.submittedAt.toISOString().slice(0, 10)}</span>
                  {sub.rejectionNote && <span className="text-destructive">Rejected: {sub.rejectionNote}</span>}
                  <span className="ml-auto">{status === "PENDING" && <GradeReviewActions submissionId={sub.id} canReview />}</span>
                </div>
                <div className="mt-2 overflow-auto rounded border">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-muted-foreground">
                        <th className="p-2">Student</th><th className="p-2">Previous</th><th className="p-2">New</th><th className="p-2">%</th><th className="p-2">Change</th>
                        {user?.role === "ADMIN" && <th className="p-2">Override</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {snapshot.map((r) => (
                        <tr key={r.enrollmentId} className="border-b last:border-0">
                          <td className="p-2">{r.name}</td>
                          <td className="p-2">{r.previousGrade ?? "—"}</td>
                          <td className="p-2 font-medium">{r.grade ?? "—"}</td>
                          <td className="p-2">{r.percent === null ? "—" : r.percent.toFixed(1)}</td>
                          <td className="p-2">{r.previousGrade && r.grade && r.previousGrade !== r.grade ? <Badge variant="destructive">changed</Badge> : "—"}</td>
                          {user?.role === "ADMIN" && (
                            <td className="p-2"><OverrideGradeForm enrollmentId={r.enrollmentId} /></td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
          {rows.length === 0 && <p className="text-sm text-muted-foreground">None.</p>}
        </div>
      ))}
    </section>
  );
}

export default function GradeSubmissionsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <GradeSubmissionsPageContent />
    </Suspense>
  );
}
