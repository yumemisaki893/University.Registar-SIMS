import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

const SEVERITY_ORDER: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

async function CounselorLandingPageContent() {
  await requireRole("COUNSELOR", "ADMIN", "REGISTRAR");
  const alerts = await prisma.earlyWarningAlert.findMany({
    where: { resolvedAt: null },
    orderBy: { raisedAt: "desc" },
    take: 200,
    include: { student: { select: { studentId: true, firstName: true, lastName: true, program: true } } },
  });
  const sorted = [...alerts].sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9));

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Counselor — Early Warning Alerts</h1>
      <div className="space-y-2">
        {sorted.map((a) => (
          <Link key={a.id} href={`/counselor/students/${a.studentId}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm hover:bg-accent">
            <Badge variant={a.severity === "CRITICAL" ? "destructive" : a.severity === "HIGH" ? "secondary" : "outline"}>{a.severity}</Badge>
            <span className="font-medium">{a.category.replace(/_/g, " ")}</span>
            <span>{a.student.lastName}, {a.student.firstName} ({a.student.studentId}) · {a.student.program}</span>
            <span className="text-muted-foreground">{a.rationale}</span>
          </Link>
        ))}
        {sorted.length === 0 && <p className="text-sm text-muted-foreground">No active alerts.</p>}
      </div>
    </section>
  );
}

export default function CounselorLandingPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CounselorLandingPageContent />
    </Suspense>
  );
}
