import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { CoResearcherForm, ProjectOutputForm, ProjectWorkflowButtons, SuggestReviewersButton } from "@/components/research/forms";

async function ResearchProjectDetailPageContent({ params }: PageProps<"/research/projects/[id]">) {
  await requireRole("RESEARCH_DIRECTOR", "ADMIN", "FACULTY", "DEPARTMENT_HEAD", "ICT_SENIOR", "INSTITUTIONAL_RESEARCHER");
  const { id } = await params;
  const [project, faculty] = await Promise.all([
    prisma.researchProject.findUnique({ where: { id }, include: { leadFaculty: { select: { firstName: true, lastName: true } }, center: { select: { code: true } }, outputs: { orderBy: { date: "desc" } }, grant: { select: { id: true, title: true } } } }).catch(() => null),
    prisma.faculty.findMany({ where: { isActive: true, isResearchFaculty: true }, orderBy: { lastName: "asc" }, take: 100, select: { id: true, firstName: true, lastName: true } }).catch(() => []),
  ]);
  if (!project) return <p className="text-sm text-destructive">Project not found.</p>;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{project.title}</h1>
        <Badge variant="outline">{project.code}</Badge>
        <Badge>{project.status.replace(/_/g, " ")}</Badge>
        <ProjectWorkflowButtons projectId={project.id} status={project.status} />
      </div>
      <div className="space-y-2 rounded-md border p-4 text-sm">
        <p className="text-muted-foreground">{project.abstract}</p>
        <p><strong>Lead:</strong> {project.leadFaculty.lastName}, {project.leadFaculty.firstName} · <strong>Area:</strong> {project.researchArea}{project.center ? ` · <strong>Center:</strong> ${project.center.code}` : ""}</p>
        <p><strong>Keywords:</strong> {(project.keywordsJson as string[]).join(", ")}</p>
        {project.grant && <p><strong>Grant:</strong> {project.grant.title}</p>}
        <SuggestReviewersButton projectId={project.id} />
      </div>
      <CoResearcherForm projectId={project.id} faculty={faculty.map((f) => ({ id: f.id, label: `${f.lastName}, ${f.firstName}` }))} />
      <ProjectOutputForm projectId={project.id} />
      <div className="space-y-1">
        {project.outputs.map((o) => (
          <div key={o.id} className="rounded-md border p-2 text-sm">
            <span className="font-medium">{o.title}</span> <Badge variant="outline">{o.outputType.replace(/_/g, " ")}</Badge>
            <span className="text-muted-foreground"> · {o.date.toISOString().slice(0, 10)}{o.externalUrl ? <> · <a className="underline" href={o.externalUrl} target="_blank" rel="noreferrer">link</a></> : ""}</span>
          </div>
        ))}
        {project.outputs.length === 0 && <p className="text-sm text-muted-foreground">No outputs recorded.</p>}
      </div>
    </section>
  );
}

export default function ResearchProjectDetailPage(props: Parameters<typeof ResearchProjectDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ResearchProjectDetailPageContent {...props} />
    </Suspense>
  );
}
