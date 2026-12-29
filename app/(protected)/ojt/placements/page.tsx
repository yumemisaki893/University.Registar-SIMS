import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ProposePlacementForm } from "@/components/phase13/forms";

async function OjtPlacementsPageContent({ searchParams }: PageProps<"/ojt/placements">) {
  await requireRole("ADMIN", "OJT_COORDINATOR", "REGISTRAR");
  const sp = await searchParams;
  const status = typeof sp?.status === "string" ? sp.status : undefined;
  const [rows, programs, companies, supervisors, students, faculty] = await Promise.all([
    prisma.ojtPlacement.findMany({
      where: status ? { status: status as never } : {},
      orderBy: { proposedAt: "desc" }, take: 100,
      include: {
        student: { select: { studentId: true, lastName: true, firstName: true } },
        company: { select: { name: true } },
        ojtProgram: { select: { code: true, requiredHours: true } },
      },
    }).catch(() => []),
    prisma.ojtProgram.findMany({ where: { isActive: true }, select: { id: true, code: true, name: true } }).catch(() => []),
    prisma.hostCompany.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, isVerified: true } }).catch(() => []),
    prisma.companySupervisor.findMany({ where: { isActive: true }, select: { id: true, firstName: true, lastName: true, company: { select: { name: true } } } }).catch(() => []),
    prisma.student.findMany({ where: { softDeleted: false, status: "ACTIVE" }, orderBy: { lastName: "asc" }, take: 200, select: { id: true, studentId: true, firstName: true, lastName: true } }).catch(() => []),
    prisma.faculty.findMany({ where: { isActive: true }, orderBy: { lastName: "asc" }, take: 100, select: { id: true, firstName: true, lastName: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">OJT Placements</h1>
      <ProposePlacementForm
        programs={programs.map((p) => ({ id: p.id, label: `${p.code} — ${p.name}` }))}
        companies={companies.map((c) => ({ id: c.id, label: `${c.name}${c.isVerified ? "" : " (UNVERIFIED)"}` }))}
        supervisors={supervisors.map((s) => ({ id: s.id, label: `${s.lastName}, ${s.firstName} (${s.company.name})` }))}
        students={students.map((s) => ({ id: s.id, label: `${s.lastName}, ${s.firstName} (${s.studentId})` }))}
        faculty={faculty.map((f) => ({ id: f.id, label: `${f.lastName}, ${f.firstName}` }))}
      />
      <form method="get" className="flex items-end gap-2">
        <label className="block space-y-1 text-sm">Status
          <select name="status" defaultValue={status ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="">All</option>
            {["PROPOSED", "APPROVED", "ACTIVE", "COMPLETED", "TERMINATED", "WITHDRAWN"].map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Filter</button>
      </form>
      <div className="space-y-2">
        {rows.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <Link className="font-medium underline" href={`/ojt/placements/${p.id}`}>{p.student.lastName}, {p.student.firstName} ({p.student.studentId})</Link>
            <Badge variant={p.status === "ACTIVE" ? "default" : p.status === "COMPLETED" ? "default" : "secondary"}>{p.status}</Badge>
            <span className="text-muted-foreground">{p.ojtProgram.code} @ {p.company.name} · {p.completedHours}/{p.expectedHours}h{p.finalGrade ? ` · grade ${p.finalGrade}` : ""}</span>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No placements.</p>}
      </div>
    </section>
  );
}

export default function OjtPlacementsPage(props: Parameters<typeof OjtPlacementsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <OjtPlacementsPageContent {...props} />
    </Suspense>
  );
}
