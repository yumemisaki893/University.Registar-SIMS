import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ProjectForm } from "@/components/research/forms";

async function ResearchProjectsPageContent() {
  await requireRole("RESEARCH_DIRECTOR", "ADMIN", "FACULTY", "DEPARTMENT_HEAD", "ICT_SENIOR", "INSTITUTIONAL_RESEARCHER");
  const [projects, faculty, departments, campuses, centers] = await Promise.all([
    prisma.researchProject.findMany({ orderBy: { createdAt: "desc" }, take: 100, include: { leadFaculty: { select: { firstName: true, lastName: true } }, _count: { select: { outputs: true } } } }).catch(() => []),
    prisma.faculty.findMany({ where: { isActive: true, isResearchFaculty: true }, orderBy: { lastName: "asc" }, take: 100, select: { id: true, firstName: true, lastName: true } }).catch(() => []),
    prisma.department.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
    prisma.institutionCampus.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
    prisma.researchCenter.findMany({ where: { isActive: true }, orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Research Projects</h1>
      <ProjectForm faculty={faculty.map((f) => ({ id: f.id, label: `${f.lastName}, ${f.firstName}` }))} departments={departments} campuses={campuses} centers={centers} />
      <div className="space-y-2">
        {projects.map((p) => (
          <Link key={p.id} href={`/research/projects/${p.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{p.title}</span>
            <Badge variant="outline">{p.code}</Badge>
            <Badge>{p.status.replace(/_/g, " ")}</Badge>
            <span className="text-muted-foreground">{p.leadFaculty.lastName} · {p._count.outputs} outputs{p.ethicsRequired ? " · ethics required" : ""}</span>
          </Link>
        ))}
        {projects.length === 0 && <p className="text-sm text-muted-foreground">No projects yet.</p>}
      </div>
    </section>
  );
}

export default function ResearchProjectsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ResearchProjectsPageContent />
    </Suspense>
  );
}
