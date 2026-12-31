import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { CampusForm, DepartmentForm, ProgramForm2, SubjectForm, ToggleButton } from "@/components/governance/structure-forms";

async function StructurePageContent() {
  await requireRole("SENIOR_ADMIN");
  const [campuses, departments, programs, subjects] = await Promise.all([
    prisma.institutionCampus.findMany({ orderBy: { code: "asc" }, take: 200 }).catch(() => []),
    prisma.department.findMany({ orderBy: { name: "asc" }, take: 200 }).catch(() => []),
    prisma.program.findMany({ orderBy: { name: "asc" }, take: 200, include: { department: { select: { code: true } } } }).catch(() => []),
    prisma.subject.findMany({ orderBy: { code: "asc" }, take: 200 }).catch(() => []),
  ]);
  const parents = departments.filter((d) => d.type === "COLLEGE");
  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">Institution Structure (SENIOR_ADMIN)</h1>
      <p className="text-sm text-muted-foreground">Only a SENIOR_ADMIN can add or remove campuses, departments, programs and subjects.</p>

      <div className="space-y-3">
        <h2 className="text-lg font-medium">Campuses</h2>
        <CampusForm />
        {campuses.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{c.name}</span>
            <Badge variant="outline">{c.code}</Badge>
            {c.isMain && <Badge>MAIN</Badge>}
            {!c.isActive && <Badge variant="destructive">INACTIVE</Badge>}
            <ToggleButton kind="campus" id={c.id} isActive={c.isActive} label={c.name} />
          </div>
        ))}
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-medium">Departments</h2>
        <DepartmentForm campuses={campuses.map((c) => ({ id: c.id, code: c.code }))} parents={parents.map((p) => ({ id: p.id, code: p.code, name: p.name }))} />
        {departments.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{d.name}</span>
            <Badge variant="outline">{d.code}</Badge>
            <Badge>{d.type}</Badge>
            {!d.isActive && <Badge variant="destructive">INACTIVE</Badge>}
            <ToggleButton kind="department" id={d.id} isActive={d.isActive} label={d.name} />
          </div>
        ))}
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-medium">Programs (courses of study)</h2>
        <ProgramForm2 departments={departments.map((d) => ({ id: d.id, code: d.code }))} />
        {programs.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{p.name}</span>
            <Badge variant="outline">{p.code}</Badge>
            <Badge variant="secondary">{p.department.code}</Badge>
            {!p.isActive && <Badge variant="destructive">INACTIVE</Badge>}
            <ToggleButton kind="program" id={p.id} isActive={p.isActive} label={p.name} />
          </div>
        ))}
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-medium">Subjects (courses)</h2>
        <SubjectForm />
        {subjects.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{s.title}</span>
            <Badge variant="outline">{s.code}</Badge>
            <Badge variant="secondary">{s.units} units</Badge>
            {!s.isActive && <Badge variant="destructive">INACTIVE</Badge>}
            <ToggleButton kind="subject" id={s.id} isActive={s.isActive} label={s.title} />
          </div>
        ))}
      </div>
    </section>
  );
}

export default function StructurePage() {
  return <Suspense><StructurePageContent /></Suspense>;
}
