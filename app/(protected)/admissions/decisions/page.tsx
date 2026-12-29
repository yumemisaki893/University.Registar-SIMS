import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { computeDecisionEligibility } from "@/lib/admissions/decisions";
import { DecisionForm } from "@/components/admissions/officer-forms";

async function AdmissionsDecisionsPageContent() {
  await requireRole("ADMIN", "ADMISSIONS_OFFICER");
  const rows = await prisma.application.findMany({
    where: { status: { in: ["FOR_DECISION", "INTERVIEW_COMPLETED", "EXAM_COMPLETED"] } },
    orderBy: { submittedAt: "asc" },
    take: 50,
    include: { applicant: { select: { firstName: true, lastName: true } } },
  });
  const eligibility = new Map<string, Awaited<ReturnType<typeof computeDecisionEligibility>>>();
  for (const r of rows.slice(0, 25)) {
    const e = await computeDecisionEligibility(r.id).catch(() => null);
    if (e) eligibility.set(r.id, e);
  }
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Decision Queue ({rows.length})</h1>
      <div className="space-y-3">
        {rows.map((r) => {
          const e = eligibility.get(r.id);
          return (
            <div key={r.id} className="space-y-2 rounded-md border p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Link className="font-medium underline" href={`/admissions/applications/${r.id}?tab=Decision`}>{r.applicationNumber}</Link>
                <span>{r.applicant.lastName}, {r.applicant.firstName}</span>
                <Badge>{r.status.replace(/_/g, " ")}</Badge>
                {e && (
                  <>
                    <Badge variant={e.readyForDecision ? "default" : "destructive"}>{e.readyForDecision ? "READY" : "BLOCKED"}</Badge>
                    <span className="text-muted-foreground">quota left {e.quotaRemaining}{e.recommendedDecision ? ` · recommended ${e.recommendedDecision}` : ""}</span>
                  </>
                )}
              </div>
              {e && e.blockers.length > 0 && <p className="text-xs text-destructive">{e.blockers.join(" · ")}</p>}
              <DecisionForm applicationId={r.id} />
            </div>
          );
        })}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No applications awaiting decision.</p>}
      </div>
    </section>
  );
}

export default function AdmissionsDecisionsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AdmissionsDecisionsPageContent />
    </Suspense>
  );
}
