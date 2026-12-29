import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { EmployerPostingForm } from "@/components/phase13/forms";

async function NewEmployerPostingPageContent() {
  const user = await requireRole("EMPLOYER_PARTNER", "ADMIN", "CAREER_COUNSELOR", "ALUMNI_RELATIONS_OFFICER");
  const account = user.role === "EMPLOYER_PARTNER"
    ? await prisma.employerAccount.findUnique({ where: { userId: user.id }, select: { employerId: true } }).catch(() => null)
    : null;
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">New Job Posting</h1>
      <EmployerPostingForm employerId={account?.employerId ?? undefined} />
    </section>
  );
}

export default function NewEmployerPostingPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <NewEmployerPostingPageContent />
    </Suspense>
  );
}
