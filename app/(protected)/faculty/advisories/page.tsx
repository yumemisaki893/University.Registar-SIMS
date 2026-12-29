import { Suspense } from "react";
import Link from "next/link";
import { getCurrentFaculty } from "@/lib/faculty/actions";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ForbiddenBoundary } from "@/components/layout/forbidden";

async function AdvisoriesPageContent() {
  const faculty = await getCurrentFaculty().catch(() => null);
  if (!faculty?.isAdviser) {
    return <ForbiddenBoundary forbidden error={new Error("Advisory view requires faculty adviser status (isAdviser).")} />;
  }
  const advisees = await prisma.student.findMany({
    where: { adviserId: faculty.id, softDeleted: false },
    orderBy: { lastName: "asc" },
    include: {
      earlyWarnings: { where: { resolvedAt: null }, orderBy: { raisedAt: "desc" } },
    },
  });
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">My Advisees ({advisees.length})</h1>
      <div className="space-y-2">
        {advisees.map((s) => (
          <div key={s.id} className="rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Link className="font-medium underline" href={`/counselor/students/${s.id}`}>{s.lastName}, {s.firstName} ({s.studentId})</Link>
              {s.earlyWarnings.length > 0 && <Badge variant="destructive">{s.earlyWarnings.length} open alert(s)</Badge>}
            </div>
            <ul className="mt-1 text-muted-foreground">
              {s.earlyWarnings.map((a) => <li key={a.id}>{a.severity} · {a.category.replace(/_/g, " ")} — {a.rationale}</li>)}
            </ul>
          </div>
        ))}
        {advisees.length === 0 && <p className="text-sm text-muted-foreground">No advisees assigned yet.</p>}
      </div>
    </section>
  );
}

export default function AdvisoriesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AdvisoriesPageContent />
    </Suspense>
  );
}
