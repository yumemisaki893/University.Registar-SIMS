import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { VerifyEmployerAccountButton } from "@/components/phase13/forms";

async function EmployerProfilePageContent() {
  const user = await requireRole("EMPLOYER_PARTNER", "ADMIN", "CAREER_COUNSELOR", "ALUMNI_RELATIONS_OFFICER");
  const accounts = user.role === "EMPLOYER_PARTNER"
    ? await prisma.employerAccount.findMany({ where: { userId: user.id }, include: { employer: true } }).catch(() => [])
    : await prisma.employerAccount.findMany({ include: { employer: { select: { name: true, isVerified: true } } }, take: 50 }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Employer Account</h1>
      <div className="space-y-2">
        {accounts.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{a.employer.name}</span>
            <Badge variant="outline">{a.role}</Badge>
            <Badge variant={a.isActive ? "default" : "secondary"}>{a.isActive ? "active" : "inactive"}</Badge>
            <Badge variant={a.employer.isVerified ? "default" : "secondary"}>{a.employer.isVerified ? "verified employer" : "unverified"}</Badge>
            <span className="ml-auto"><VerifyEmployerAccountButton accountId={a.id} /></span>
          </div>
        ))}
        {accounts.length === 0 && <p className="text-sm text-muted-foreground">No employer account linked. Accounts are created by the Alumni Relations Officer.</p>}
      </div>
    </section>
  );
}

export default function EmployerProfilePage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <EmployerProfilePageContent />
    </Suspense>
  );
}
