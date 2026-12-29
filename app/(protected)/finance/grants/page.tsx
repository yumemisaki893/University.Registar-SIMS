import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { GrantTransitionButtons } from "@/components/finance/finance-clients";
import { ApplyScholarshipForm } from "@/components/finance/apply-scholarship-form";

const STATUSES = ["APPLIED", "UNDER_REVIEW", "APPROVED", "DISBURSED", "LIQUIDATED", "REJECTED", "CANCELLED"] as const;

async function GrantsPageContent({ searchParams }: PageProps<"/finance/grants">) {
  await requireRole("FINANCE", "ADMIN", "REGISTRAR");
  const sp = await searchParams;
  const status = typeof sp?.status === "string" ? sp.status : undefined;
  const [rows, scholarships, students, terms] = await Promise.all([
    prisma.scholarshipGrant.findMany({
      where: status ? { status: status as never } : {},
      orderBy: { appliedAt: "desc" },
      take: 300,
      include: {
        scholarship: { select: { code: true, sponsor: true } },
        student: { select: { studentId: true, firstName: true, lastName: true } },
      },
    }),
    prisma.scholarship.findMany({ where: { isActive: true }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
    prisma.student.findMany({ where: { softDeleted: false }, orderBy: { lastName: "asc" }, take: 200, select: { id: true, studentId: true, firstName: true, lastName: true } }),
    prisma.term.findMany({ orderBy: { startDate: "desc" }, select: { id: true, code: true } }),
  ]);

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Scholarship Grants</h1>
      <ApplyScholarshipForm
        scholarships={scholarships}
        students={students.map((s) => ({ id: s.id, label: `${s.lastName}, ${s.firstName} (${s.studentId})` }))}
        terms={terms}
      />
      <form method="get" className="flex items-end gap-2">
        <label className="block space-y-1 text-sm">Status
          <select name="status" defaultValue={status ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="">All</option>
            {STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Filter</button>
      </form>
      <div className="space-y-2">
        {rows.map((g) => (
          <div key={g.id} className="rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{g.scholarship.code}</span>
              <span>{g.student?.lastName ?? '—'}, {g.student?.firstName ?? '—'} ({g.student?.studentId ?? '—'})</span>
              <Badge variant={g.status === "LIQUIDATED" ? "default" : g.status === "REJECTED" ? "destructive" : "secondary"}>{g.status}</Badge>
              <span className="text-muted-foreground">AY {g.academicYear}{g.disbursedAmount ? ` · disbursed ${g.disbursedAmount.toFixed(2)} (${g.disbursementRef ?? ""})` : ""}</span>
            </div>
            <pre className="mt-1 overflow-auto rounded bg-muted p-2 text-xs">Docs: {JSON.stringify(g.requiredDocumentsJson)}</pre>
            <div className="mt-2"><GrantTransitionButtons grantId={g.id} status={g.status} /></div>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No grants.</p>}
      </div>
    </section>
  );
}

export default function GrantsPage(props: Parameters<typeof GrantsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <GrantsPageContent {...props} />
    </Suspense>
  );
}
