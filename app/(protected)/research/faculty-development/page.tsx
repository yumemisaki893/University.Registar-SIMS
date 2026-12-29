import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { DevelopmentGrantActions } from "@/components/research/forms2";

async function FacultyDevelopmentAdminPageContent() {
  await requireRole("RESEARCH_DIRECTOR", "ADMIN", "ICT_SENIOR");
  const grants = await prisma.facultyDevelopmentGrant.findMany({ orderBy: { createdAt: "desc" }, take: 100, include: { faculty: { select: { firstName: true, lastName: true } } } }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Faculty Development Grants</h1>
      <div className="space-y-2">
        {grants.map((g) => (
          <div key={g.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{g.title}</span>
            <Badge>{String(g.status).replace(/_/g, " ")}</Badge>
            <span className="text-muted-foreground">{g.faculty.lastName} · {String(g.grantType).replace(/_/g, " ")}{g.amount ? ` · ₱${Number(g.amount).toLocaleString()}` : ""}</span>
            <DevelopmentGrantActions grantId={g.id} />
          </div>
        ))}
        {grants.length === 0 && <p className="text-sm text-muted-foreground">No applications yet.</p>}
      </div>
    </section>
  );
}

export default function FacultyDevelopmentAdminPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <FacultyDevelopmentAdminPageContent />
    </Suspense>
  );
}
