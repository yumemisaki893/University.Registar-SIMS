import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ClosePostingButton, JobPostingForm } from "@/components/campus/forms";

async function JobPostingsPageContent() {
  const user = await requireRole("ADMIN", "CAREER_COUNSELOR", "REGISTRAR");
  const rows = await prisma.jobPosting.findMany({
    orderBy: { postedAt: "desc" }, take: 100,
    include: { employer: { select: { name: true, isVerified: true } }, _count: { select: { applications: true } } },
  }).catch(() => []);
  const employers = await prisma.employer.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, isVerified: true } }).catch(() => []);
  const isCareer = user.role === "ADMIN" || user.role === "CAREER_COUNSELOR";
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Job Postings</h1>
      {isCareer && <JobPostingForm employers={employers.map((e) => ({ id: e.id, label: `${e.name}${e.isVerified ? "" : " (UNVERIFIED)"}` }))} />}
      <div className="space-y-2">
        {rows.map((j) => (
          <div key={j.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{j.title}</span>
            <span className="text-muted-foreground">{j.employer.name} · {j.employmentType}{j.location ? ` · ${j.location}` : ""}</span>
            <Badge variant={j.status === "ACTIVE" ? "default" : "secondary"}>{j.status}</Badge>
            <Badge variant="outline">{j._count.applications} applications</Badge>
            {j.salaryRangeMin && <span className="text-xs text-muted-foreground">₱{j.salaryRangeMin.toFixed(0)}{j.salaryRangeMax ? `–${j.salaryRangeMax.toFixed(0)}` : ""}</span>}
            {isCareer && j.status === "ACTIVE" && <span className="ml-auto"><ClosePostingButton jobPostingId={j.id} /></span>}
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No postings.</p>}
      </div>
    </section>
  );
}

export default function JobPostingsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <JobPostingsPageContent />
    </Suspense>
  );
}
