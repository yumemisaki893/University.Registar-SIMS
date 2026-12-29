import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function AdmissionsInterviewsPageContent() {
  const user = await requireRole("ADMIN", "ADMISSIONS_OFFICER", "ADMISSIONS_EVALUATOR");
  const rows = await prisma.interview.findMany({
    where: user.role === "ADMISSIONS_EVALUATOR"
      ? { OR: [{ interviewerIdsJson: { array_contains: user.id } }] }
      : {},
    orderBy: { scheduledAt: "asc" },
    take: 300,
    include: {
      application: {
        include: { applicant: { select: { firstName: true, lastName: true } } },
      },
    },
  });
  const byDay = new Map<string, typeof rows>();
  for (const r of rows) {
    const day = r.scheduledAt.toISOString().slice(0, 10);
    byDay.set(day, [...(byDay.get(day) ?? []), r]);
  }
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Interviews {user.role === "ADMISSIONS_EVALUATOR" ? "(mine)" : ""}</h1>
      {[...byDay.entries()].map(([day, items]) => (
        <div key={day}>
          <h2 className="font-semibold">{day}</h2>
          <div className="mt-1 space-y-1">
            {items.map((iv) => (
              <div key={iv.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
                <span className="font-medium">{iv.scheduledAt.toISOString().slice(11, 16)}</span>
                <Link className="underline" href={`/admissions/applications/${iv.applicationId}?tab=Interview`}>
                  {iv.application.applicant.lastName}, {iv.application.applicant.firstName}
                </Link>
                <span className="text-muted-foreground">{iv.application.applicationNumber} · {iv.mode} · {iv.durationMinutes}m</span>
                <Badge variant={iv.status === "COMPLETED" ? "default" : "secondary"}>{iv.status}</Badge>
                {iv.recommendation && <Badge variant="outline">{iv.recommendation}</Badge>}
              </div>
            ))}
          </div>
        </div>
      ))}
      {rows.length === 0 && <p className="text-sm text-muted-foreground">No interviews scheduled.</p>}
    </section>
  );
}

export default function AdmissionsInterviewsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AdmissionsInterviewsPageContent />
    </Suspense>
  );
}
