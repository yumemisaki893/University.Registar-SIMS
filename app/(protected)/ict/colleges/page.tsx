import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { CollegeForm, ProgramForm } from "@/components/governance/forms";

async function IctCollegesPageContent() {
  await requireRole("ICT_ADMIN", "ICT_SENIOR", "ADMIN", "DEPARTMENT_ADMIN");
  const [departments, campuses, programs] = await Promise.all([
    prisma.department.findMany({ orderBy: [{ campusId: "asc" }, { name: "asc" }], include: { campus: { select: { code: true } }, head: { select: { firstName: true, lastName: true } }, _count: { select: { programs: true, students: true, faculty: true, children: true } } } }).catch(() => []),
    prisma.institutionCampus.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
    prisma.program.findMany({ orderBy: { name: "asc" }, take: 200, include: { department: { select: { code: true } } } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Colleges & Departments</h1>
      <CollegeForm campuses={campuses} />
      <ProgramForm departments={departments.map((d) => ({ id: d.id, code: d.code }))} />
      <div className="space-y-2">
        {departments.map((d) => (
          <Link key={d.id} href={`/ict/colleges/${d.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{d.name}</span>
            <Badge variant="outline">{d.code}</Badge>
            <Badge>{d.type}</Badge>
            <Badge variant="secondary">{d.campus.code}</Badge>
            {!d.isActive && <Badge variant="destructive">INACTIVE</Badge>}
            <span className="text-muted-foreground">{d._count.programs} programs · {d._count.students} students · {d._count.faculty} faculty{d.head ? ` · Head: ${d.head.lastName}` : ""}</span>
          </Link>
        ))}
        {departments.length === 0 && <p className="text-sm text-muted-foreground">No departments yet.</p>}
      </div>
      <div className="space-y-1">
        <h2 className="font-semibold">Programs</h2>
        {programs.map((p) => (
          <p key={p.id} className="text-sm"><Link className="underline" href={`/ict/programs/${p.id}/campuses`}>{p.name}</Link> <span className="text-muted-foreground">({p.department.code})</span></p>
        ))}
      </div>
    </section>
  );
}

export default function IctCollegesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IctCollegesPageContent />
    </Suspense>
  );
}
