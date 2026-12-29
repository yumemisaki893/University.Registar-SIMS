import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { EmployerForm, VerifyEmployerButton } from "@/components/campus/forms";

async function EmployersPageContent() {
  await requireRole("ADMIN", "CAREER_COUNSELOR", "REGISTRAR");
  const rows = await prisma.employer.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { jobPostings: true } } } }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Employers</h1>
      <EmployerForm />
      <div className="space-y-2">
        {rows.map((e) => (
          <div key={e.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{e.name}</span>
            <Badge variant="outline">{e.industry}</Badge>
            <Badge variant={e.isVerified ? "default" : "secondary"}>{e.isVerified ? "verified" : "unverified"}</Badge>
            <span className="text-muted-foreground">{e.contactPersonName} · {e.contactEmail} · {e._count.jobPostings} postings</span>
            {!e.isVerified && <span className="ml-auto"><VerifyEmployerButton employerId={e.id} /></span>}
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No employers yet.</p>}
      </div>
    </section>
  );
}

export default function EmployersPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <EmployersPageContent />
    </Suspense>
  );
}
