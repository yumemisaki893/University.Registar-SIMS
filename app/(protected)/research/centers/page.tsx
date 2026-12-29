import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { DeactivateCenterButton, ResearchCenterForm } from "@/components/research/forms";

async function ResearchCentersPageContent() {
  await requireRole("RESEARCH_DIRECTOR", "ADMIN", "DEPARTMENT_HEAD", "ICT_SENIOR");
  const [centers, departments, campuses, faculty] = await Promise.all([
    prisma.researchCenter.findMany({ orderBy: { code: "asc" }, include: { campus: { select: { code: true } }, director: { select: { firstName: true, lastName: true } }, _count: { select: { projects: true, grants: true } } } }).catch(() => []),
    prisma.department.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
    prisma.institutionCampus.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
    prisma.faculty.findMany({ where: { isActive: true }, orderBy: { lastName: "asc" }, take: 100, select: { id: true, firstName: true, lastName: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Research Centers</h1>
      <ResearchCenterForm departments={departments} campuses={campuses} faculty={faculty.map((f) => ({ id: f.id, label: `${f.lastName}, ${f.firstName}` }))} />
      <div className="space-y-2">
        {centers.map((c) => (
          <div key={c.id} className="space-y-2 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{c.name}</span>
              <Badge variant="outline">{c.code}</Badge>
              <Badge>{c.type.replace(/_/g, " ")}</Badge>
              <Badge variant="secondary">{c.campus.code}</Badge>
              {!c.isActive && <Badge variant="destructive">INACTIVE</Badge>}
              <span className="text-muted-foreground">{c._count.projects} projects · {c._count.grants} grants{c.director ? ` · Director: ${c.director.lastName}` : ""}</span>
              {c.isActive && <DeactivateCenterButton id={c.id} />}
            </div>
            {(c.focusAreasJson as string[] | null)?.length ? <p className="text-muted-foreground">Focus: {(c.focusAreasJson as string[]).join(", ")}</p> : null}
          </div>
        ))}
        {centers.length === 0 && <p className="text-sm text-muted-foreground">No centers yet.</p>}
      </div>
    </section>
  );
}

export default function ResearchCentersPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ResearchCentersPageContent />
    </Suspense>
  );
}
