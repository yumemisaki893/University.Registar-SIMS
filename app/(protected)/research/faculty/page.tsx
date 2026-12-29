import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function ResearchFacultyPageContent() {
  await requireRole("RESEARCH_DIRECTOR", "ADMIN", "FACULTY", "DEPARTMENT_HEAD", "ICT_SENIOR", "IRB_CHAIR", "IRB_MEMBER");
  const faculty = await prisma.faculty.findMany({
    where: { isActive: true, OR: [{ isResearchFaculty: true }, { researchProfile: { isNot: null } }] },
    orderBy: { lastName: "asc" }, take: 200,
    include: { researchProfile: true, _count: { select: { leadProjects: true } } },
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Faculty Research Profiles</h1>
      <div className="space-y-2">
        {faculty.map((f) => (
          <Link key={f.id} href={`/research/faculty/${f.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{f.lastName}, {f.firstName}</span>
            {f.isResearchFaculty && <Badge>Research faculty</Badge>}
            {f.researchProfile?.orcidId && <Badge variant="outline">ORCID {f.researchProfile.orcidId}</Badge>}
            {f.isIRBMember && <Badge variant="secondary">IRB member</Badge>}
            <span className="text-muted-foreground">{f._count.leadProjects} projects led{f.researchProfile?.expertiseJson ? ` · ${((f.researchProfile.expertiseJson as string[]) ?? []).join(", ")}` : ""}</span>
          </Link>
        ))}
        {faculty.length === 0 && <p className="text-sm text-muted-foreground">No research-flagged faculty yet. Flag faculty with isResearchFaculty or create a profile.</p>}
      </div>
    </section>
  );
}

export default function ResearchFacultyPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ResearchFacultyPageContent />
    </Suspense>
  );
}
