import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ReviewApplicationButton } from "@/components/campus/forms";

async function CareerApplicationsPageContent() {
  await requireRole("ADMIN", "CAREER_COUNSELOR");
  const rows = await prisma.jobApplication.findMany({
    orderBy: { appliedAt: "desc" }, take: 100,
    include: {
      jobPosting: { select: { title: true, employer: { select: { name: true } } } },
      student: { select: { studentId: true, lastName: true, firstName: true, program: true, yearLevel: true } },
    },
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Job Applications</h1>
      <div className="space-y-2">
        {rows.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{a.jobPosting.title}</span>
            <span className="text-muted-foreground">{a.jobPosting.employer.name} · {a.student.lastName}, {a.student.firstName} ({a.student.studentId}) · {a.student.program} Y{a.student.yearLevel}</span>
            <Badge variant={a.status === "HIRED" ? "default" : a.status === "REJECTED" ? "destructive" : "secondary"}>{a.status}</Badge>
            {a.resumeBlobUrl && <a className="underline" href={a.resumeBlobUrl}>Resume</a>}
            <span className="ml-auto"><ReviewApplicationButton applicationId={a.id} /></span>
            {a.feedback && <p className="w-full text-xs text-muted-foreground">Feedback: {a.feedback}</p>}
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No applications.</p>}
      </div>
    </section>
  );
}

export default function CareerApplicationsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CareerApplicationsPageContent />
    </Suspense>
  );
}
