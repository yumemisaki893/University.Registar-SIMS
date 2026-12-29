import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { EvaluateTransferForm, SubmitTransferForm } from "@/components/transfer/transfer-actions";

async function TransferCreditsPageContent({ searchParams }: PageProps<"/admin/transfer-credits">) {
  await requireRole("ADMIN", "REGISTRAR");
  const user = await getCurrentUser();
  const sp = await searchParams;
  const status = typeof sp?.status === "string" ? sp.status : undefined;
  const [rows, students, subjects] = await Promise.all([
    prisma.transferCredit.findMany({
      where: status ? { status: status as never } : {},
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        student: { select: { studentId: true, firstName: true, lastName: true } },
        mappedSubject: { select: { code: true, title: true } },
      },
    }),
    prisma.student.findMany({ where: { softDeleted: false }, orderBy: { lastName: "asc" }, take: 200, select: { id: true, studentId: true, firstName: true, lastName: true } }),
    prisma.subject.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, title: true } }),
  ]);

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Transfer Credits</h1>
      <SubmitTransferForm
        students={students.map((s) => ({ id: s.id, label: `${s.lastName}, ${s.firstName} (${s.studentId})` }))}
        subjects={subjects}
      />
      <form method="get" className="flex items-end gap-2">
        <label className="block space-y-1 text-sm">Status
          <select name="status" defaultValue={status ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="">All</option>
            <option>SUBMITTED</option><option>UNDER_REVIEW</option><option>APPROVED</option><option>REJECTED</option>
          </select>
        </label>
        <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Filter</button>
      </form>
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.id} className="rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{r.student ? `${r.student.lastName}, ${r.student.firstName} (${r.student.studentId})` : "(applicant — pre-created)"}</span>
              <Badge variant={r.status === "APPROVED" ? "default" : r.status === "REJECTED" ? "destructive" : "secondary"}>{r.status}</Badge>
              <span className="text-muted-foreground">
                {r.externalSubjectCode} “{r.externalSubjectTitle}” ({r.externalUnits}u, {r.externalGrade}) @ {r.externalInstitution} {r.externalSchoolYear}
              </span>
              {r.mappedSubject && <span>→ {r.mappedSubject.code}</span>}
              {r.documentBlobUrl && <a className="underline" href={r.documentBlobUrl} target="_blank" rel="noreferrer">scanned TOR</a>}
            </div>
            {(r.status === "SUBMITTED" || r.status === "UNDER_REVIEW") && (
              <div className="mt-2">
                <EvaluateTransferForm id={r.id} subjects={subjects} canEvaluate={user?.role === "REGISTRAR"} />
              </div>
            )}
            {r.evaluationNote && <p className="mt-1 text-xs text-muted-foreground">Note: {r.evaluationNote}</p>}
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No transfer credits.</p>}
      </div>
    </section>
  );
}

export default function TransferCreditsPage(props: Parameters<typeof TransferCreditsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <TransferCreditsPageContent {...props} />
    </Suspense>
  );
}
