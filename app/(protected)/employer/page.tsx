import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function EmployerDashboardPageContent() {
  const user = await requireRole("EMPLOYER_PARTNER", "ADMIN", "CAREER_COUNSELOR", "ALUMNI_RELATIONS_OFFICER");
  const account = user.role === "EMPLOYER_PARTNER"
    ? await prisma.employerAccount.findUnique({ where: { userId: user.id }, include: { employer: { select: { name: true, isVerified: true } } } }).catch(() => null)
    : null;
  const employerId = account?.employerId;
  const [postings, apps, supervisees] = await Promise.all([
    prisma.jobPosting.count({ where: { ...(employerId ? { employerId } : {}), status: "ACTIVE" } }).catch(() => 0),
    prisma.jobApplication.count({ where: { jobPosting: { ...(employerId ? { employerId } : {}) }, status: "SUBMITTED" } }).catch(() => 0),
    prisma.ojtPlacement.count({ where: { status: "ACTIVE" } }).catch(() => 0),
  ]);
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Employer Portal</h1>
        {account && <Badge variant={account.employer.isVerified ? "default" : "secondary"}>{account.employer.name} {account.employer.isVerified ? "· verified" : "· unverified"}</Badge>}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Link href="/employer/postings" className="rounded-md border p-3 hover:bg-accent"><p className="text-2xl font-semibold">{postings}</p><p className="text-sm text-muted-foreground">Active postings</p></Link>
        <Link href="/employer/postings" className="rounded-md border p-3 hover:bg-accent"><p className="text-2xl font-semibold">{apps}</p><p className="text-sm text-muted-foreground">Applications awaiting review</p></Link>
        <Link href="/employer/ojt" className="rounded-md border p-3 hover:bg-accent"><p className="text-2xl font-semibold">{supervisees}</p><p className="text-sm text-muted-foreground">Active OJT placements</p></Link>
      </div>
      <p className="text-sm text-muted-foreground">Applications show masked student info until shortlisted. Full profiles (grades, finances, disciplinary records) are never exposed to employers.</p>
      <div className="flex flex-wrap gap-2 text-sm">
        <Link href="/employer/postings" className="rounded-md border px-3 py-1.5 hover:bg-accent">Postings</Link>
        <Link href="/employer/postings/new" className="rounded-md border px-3 py-1.5 hover:bg-accent">New posting</Link>
        <Link href="/employer/ojt" className="rounded-md border px-3 py-1.5 hover:bg-accent">OJT supervision</Link>
        <Link href="/employer/profile" className="rounded-md border px-3 py-1.5 hover:bg-accent">Profile</Link>
      </div>
    </section>
  );
}

export default function EmployerDashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <EmployerDashboardPageContent />
    </Suspense>
  );
}
