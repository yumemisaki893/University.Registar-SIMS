import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ClosePostingButton } from "@/components/campus/forms";

async function EmployerPostingsPageContent() {
  const user = await requireRole("EMPLOYER_PARTNER", "ADMIN", "CAREER_COUNSELOR", "ALUMNI_RELATIONS_OFFICER");
  const account = user.role === "EMPLOYER_PARTNER"
    ? await prisma.employerAccount.findUnique({ where: { userId: user.id }, select: { employerId: true } }).catch(() => null)
    : null;
  const rows = await prisma.jobPosting.findMany({
    where: account ? { employerId: account.employerId } : {},
    orderBy: { postedAt: "desc" }, take: 50,
    include: { _count: { select: { applications: true } }, employer: { select: { name: true } } },
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <div className="flex items-center gap-2">
        <h1 className="text-xl font-semibold">My Postings</h1>
        <Link href="/employer/postings/new" className="ml-auto inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground">New posting</Link>
      </div>
      <div className="space-y-2">
        {rows.map((j) => (
          <div key={j.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{j.title}</span>
            <Badge variant={j.status === "ACTIVE" ? "default" : "secondary"}>{j.status}</Badge>
            <span className="text-muted-foreground">{j.employer.name} · {j._count.applications} applications</span>
            <span className="ml-auto inline-flex gap-2">
              <Link className="underline" href={`/employer/postings/${j.id}/applications`}>Applications</Link>
              {j.status === "ACTIVE" && <ClosePostingButton jobPostingId={j.id} />}
            </span>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No postings yet.</p>}
      </div>
    </section>
  );
}

export default function EmployerPostingsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <EmployerPostingsPageContent />
    </Suspense>
  );
}
