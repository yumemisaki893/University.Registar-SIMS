import { Suspense } from "react";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { FulfillDsarButton, SubmitDsarForm } from "@/components/privacy/privacy-actions";

async function PrivacyPageContent() {
  const actor = await requireUser();
  const isStaff = actor.role === "ADMIN" || actor.role === "REGISTRAR";

  let ownStudentId: string | null = null;
  if (actor.role === "STUDENT") {
    const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
    ownStudentId = me?.linkedStudentId ?? null;
  }

  const rows = await prisma.dsarRequest.findMany({
    where: isStaff ? {} : ownStudentId ? { studentId: ownStudentId } : { id: "none" },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { student: { select: { studentId: true, firstName: true, lastName: true, retentionClass: true } } },
  });

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Privacy — Data Subject Requests</h1>
      {actor.role === "STUDENT" && ownStudentId && (
        <div className="rounded-md border p-3">
          <p className="mb-2 text-sm font-medium">Your requests</p>
          <SubmitDsarForm studentId={ownStudentId} canSubmit />
        </div>
      )}
      {isStaff && (
        <p className="text-sm text-muted-foreground">
          Staff view: fulfill pending DSARs. Erasure succeeds only for NON_CRITICAL students with no
          GeneratedId/Enrollment/audit references.
        </p>
      )}
      <div className="space-y-2">
        {rows.map((r) => {
          const expired = r.expiresAt !== null && r.expiresAt < new Date();
          return (
            <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
              <span className="font-medium">{r.student.lastName}, {r.student.firstName} ({r.student.studentId})</span>
              <Badge variant="outline">{r.type}</Badge>
              <span className="text-muted-foreground">{r.student.retentionClass}</span>
              <Badge variant={r.status === "FULFILLED" ? "default" : "secondary"}>{r.status}</Badge>
              <span className="text-muted-foreground">{r.createdAt.toISOString().slice(0, 10)}</span>
              {r.status === "FULFILLED" && r.downloadUrl && !expired && (
                <a className="underline" href={r.downloadUrl} target="_blank" rel="noreferrer">Download export (expires {r.expiresAt?.toISOString().slice(0, 10)})</a>
              )}
              {r.status === "FULFILLED" && expired && <span className="text-destructive">Download expired</span>}
              {r.status === "PENDING" && actor.role === "ADMIN" && <FulfillDsarButton id={r.id} />}
            </div>
          );
        })}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No DSAR requests.</p>}
      </div>
      {isStaff && (
        <details className="rounded-md border p-3 text-sm">
          <summary className="cursor-pointer font-medium">Submit a DSAR on behalf of a student</summary>
          <div className="mt-2 space-y-2">
            <StaffSubmit />
          </div>
        </details>
      )}
    </section>
  );
}

async function StaffSubmit() {
  const students = await prisma.student.findMany({
    where: { softDeleted: false },
    orderBy: { lastName: "asc" },
    take: 200,
    select: { id: true, studentId: true, firstName: true, lastName: true },
  });
  return (
    <div className="space-y-2">
      {students.map((s) => (
        <div key={s.id} className="flex items-center gap-2">
          <span className="text-sm">{s.lastName}, {s.firstName} ({s.studentId})</span>
          <SubmitDsarForm studentId={s.id} canSubmit />
        </div>
      ))}
    </div>
  );
}

export default function PrivacyPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <PrivacyPageContent />
    </Suspense>
  );
}
