import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { Badge } from "@/components/ui/badge";
import { viewApplications } from "@/lib/employer/actions";
import { EmployerStatusButtons } from "@/components/phase13/forms";

async function EmployerApplicationsPageContent({ params }: PageProps<"/employer/postings/[id]/applications">) {
  await requireRole("EMPLOYER_PARTNER", "ADMIN", "CAREER_COUNSELOR", "ALUMNI_RELATIONS_OFFICER");
  const { id } = await params;
  const res = await viewApplications(id).catch(() => null);
  const apps = res?.ok ? res.data : [];
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Applications</h1>
      <p className="text-sm text-muted-foreground">Student details are masked until shortlisted. This view is audit-logged.</p>
      <div className="space-y-2">
        {apps.map((a) => {
          const student = a.student as { name: string; program: string; yearLevel: number; email: string | null };
          return (
            <div key={String(a.id)} className="space-y-1 rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{student.name}</span>
                <span className="text-muted-foreground">{student.program} Y{student.yearLevel}{student.email ? ` · ${student.email}` : " · contact masked"}</span>
                <Badge variant="outline">{String(a.status)}</Badge>
                <span className="ml-auto"><EmployerStatusButtons applicationId={String(a.id)} /></span>
              </div>
              {Boolean(a.coverLetter) && <p className="text-muted-foreground">{String(a.coverLetter)}</p>}
              {Boolean(a.resumeBlobUrl) && <a className="underline" href={String(a.resumeBlobUrl)}>Resume</a>}
            </div>
          );
        })}
        {apps.length === 0 && <p className="text-sm text-muted-foreground">No applications.</p>}
      </div>
    </section>
  );
}

export default function EmployerApplicationsPage(props: Parameters<typeof EmployerApplicationsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <EmployerApplicationsPageContent {...props} />
    </Suspense>
  );
}
