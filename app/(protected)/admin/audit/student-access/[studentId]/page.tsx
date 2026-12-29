import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { StudentAccessExportButton } from "@/components/governance/student-access-export";
import { enforceAccessLimit } from "@/lib/governance/rate-limits";
import { logReadAccess } from "@/lib/governance/read-log";

async function StudentAccessPageContent({ params }: PageProps<"/admin/audit/student-access/[studentId]">) {
  const actor = await requireRole("ADMIN", "ICT_ADMIN", "ICT_SENIOR", "REGISTRAR_DIRECTOR");
  const { studentId } = await params;
  await enforceAccessLimit(actor, "audit.log.view").catch(() => undefined);
  const student = await prisma.student.findUnique({ where: { id: studentId }, select: { firstName: true, lastName: true, studentId: true, departmentId: true, campusId: true } }).catch(() => null);
  const [deptCodes, campusCodes] = await Promise.all([
    prisma.department.findMany({ select: { id: true, code: true, name: true } }).catch(() => []),
    prisma.institutionCampus.findMany({ select: { id: true, code: true } }).catch(() => []),
  ]);
  const deptMap = new Map(deptCodes.map((d) => [d.id, d.code]));
  const campusMap = new Map(campusCodes.map((c) => [c.id, c.code]));
  const rows = await prisma.readAccessLog.findMany({
    where: { entityOwnerId: studentId },
    orderBy: { accessedAt: "asc" },
    take: 500,
  });
  await logReadAccess({ actorId: actor.id, actorRole: actor.role, action: "audit.log.view", entityType: "Student", entityId: studentId, entityOwnerId: studentId, outcome: "ALLOWED" });
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Who accessed this student?</h1>
        <StudentAccessExportButton studentId={studentId} />
      </div>
      {student ? (
        <p className="text-sm text-muted-foreground">{student.lastName}, {student.firstName} ({student.studentId}){student.departmentId ? ` · ${deptMap.get(student.departmentId) ?? ""}` : ""}{student.campusId ? ` · ${campusMap.get(student.campusId) ?? ""}` : ""}</p>
      ) : (
        <p className="text-sm text-destructive">Student not found: {studentId}</p>
      )}
      <div className="space-y-1">
        {rows.map((r) => (
          <div key={r.id} className="rounded border p-2 font-mono text-xs">
            {r.accessedAt.toISOString()} · {r.actorRole} · {r.action} · {r.entityType}{r.departmentId ? ` · dept ${deptMap.get(r.departmentId) ?? r.departmentId}` : ""}{r.campusId ? ` · ${campusMap.get(r.campusId) ?? r.campusId}` : ""} · {r.outcome}{r.ipHash ? ` · ip ${r.ipHash.slice(0, 8)}…` : ""}
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No recorded accesses for this student.</p>}
      </div>
    </section>
  );
}

export default function StudentAccessPage(props: Parameters<typeof StudentAccessPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <StudentAccessPageContent {...props} />
    </Suspense>
  );
}
