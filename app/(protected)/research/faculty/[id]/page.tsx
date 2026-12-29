import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { FacultyProfileForm, LinkOrcidForm } from "@/components/research/forms";
import { DevelopmentGrantActions } from "@/components/research/forms2";

async function FacultyResearchProfilePageContent({ params }: PageProps<"/research/faculty/[id]">) {
  await requireRole("RESEARCH_DIRECTOR", "ADMIN", "FACULTY", "DEPARTMENT_HEAD", "ICT_SENIOR", "IRB_CHAIR", "IRB_MEMBER");
  const { id } = await params;
  const [faculty, grants] = await Promise.all([
    prisma.faculty.findUnique({ where: { id }, include: { researchProfile: true } }).catch(() => null),
    prisma.facultyDevelopmentGrant.findMany({ where: { facultyId: id }, orderBy: { createdAt: "desc" } }).catch(() => []),
  ]);
  if (!faculty) return <p className="text-sm text-destructive">Faculty not found.</p>;
  const p = faculty.researchProfile;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{faculty.lastName}, {faculty.firstName}</h1>
        {p?.orcidId && <Badge variant="outline">ORCID {p.orcidId}</Badge>}
        {faculty.isResearchFaculty && <Badge>Research faculty</Badge>}
      </div>
      {p && (
        <div className="rounded-md border p-4 text-sm">
          <p><strong>Expertise:</strong> {(p.expertiseJson as string[]).join(", ")}</p>
          {p.googleScholarId && <p>Google Scholar: {p.googleScholarId}</p>}
          {p.scopusId && <p>Scopus: {p.scopusId}</p>}
          <p className="text-muted-foreground">Collaboration: {p.isAvailableForCollaboration ? "yes" : "no"} · Adviser: {p.isAvailableAsAdviser ? "yes" : "no"} · Panelist: {p.isAvailableAsPanelist ? "yes" : "no"} · Max concurrent: {p.maxConcurrentProjects} · Publications: {p.totalPublications}{p.lastSyncedAt ? ` · Last ORCID sync ${p.lastSyncedAt.toISOString().slice(0, 10)}` : ""}</p>
        </div>
      )}
      <div className="space-y-1">
        <h2 className="font-semibold">ORCID</h2>
        <LinkOrcidForm facultyId={faculty.id} />
      </div>
      <FacultyProfileForm facultyId={faculty.id} />
      <div className="space-y-2">
        <h2 className="font-semibold">Development grants</h2>
        {grants.map((g) => (
          <div key={g.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span className="font-medium">{g.title}</span><Badge>{g.status.replace(/_/g, " ")}</Badge>
            <DevelopmentGrantActions grantId={g.id} />
          </div>
        ))}
        {grants.length === 0 && <p className="text-sm text-muted-foreground">None.</p>}
      </div>
    </section>
  );
}

export default function FacultyResearchProfilePage(props: Parameters<typeof FacultyResearchProfilePageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <FacultyResearchProfilePageContent {...props} />
    </Suspense>
  );
}
