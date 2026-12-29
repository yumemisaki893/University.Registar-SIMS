import { Suspense } from "react";
import { getCurrentFaculty } from "@/lib/faculty/actions";
import { getFacultyEvaluationSummary } from "@/lib/evaluation/actions";
import { prisma } from "@/lib/prisma";
import { ForbiddenBoundary } from "@/components/layout/forbidden";

async function FacultySectionEvaluationsPageContent({ params }: PageProps<"/faculty/sections/[id]/evaluations">) {
  const { id } = await params;
  const faculty = await getCurrentFaculty().catch(() => null);
  const section = await prisma.section.findUnique({ where: { id }, include: { subject: true } });
  if (!section) return <p className="text-sm text-destructive">Section not found.</p>;
  if (!faculty || section.facultyId !== faculty.id) {
    return <ForbiddenBoundary forbidden error={new Error("This section is not assigned to you.")} />;
  }
  const periods = await prisma.facultyEvaluationPeriod.findMany({ where: { termId: section.termId }, orderBy: { opensAt: "desc" } });
  const summaries = await Promise.all(
    periods.map(async (p) => ({ period: p, summary: await getFacultyEvaluationSummary(faculty.id, p.id).catch(() => null) })),
  );

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Evaluations — {section.subject.code} {section.sectionCode}</h1>
      <p className="text-sm text-muted-foreground">Anonymous summaries unlock only after each period closes (anti-retaliation). No student identities are ever shown.</p>
      {summaries.map(({ period, summary }) => (
        <div key={period.id} className="rounded-md border p-3 text-sm">
          <p className="font-medium">
            {period.opensAt.toISOString().slice(0, 10)} → {period.closesAt.toISOString().slice(0, 10)}{" "}
            <span className="text-muted-foreground">{period.isActive ? "(open — locked)" : "(closed)"}</span>
          </p>
          {summary?.ok ? (
            <>
              <p className="mt-1">Overall {summary.data.overallAverage.toFixed(2)} · {summary.data.responseCount} responses</p>
              <ul className="mt-1 space-y-0.5">
                {Object.entries(summary.data.perItemAverages).map(([item, avg]) => (
                  <li key={item} className="flex justify-between"><span>{item}</span><span>{avg.toFixed(2)}</span></li>
                ))}
              </ul>
              {summary.data.comments.length > 0 && (
                <div className="mt-2">
                  <p className="font-medium">Comments (anonymous)</p>
                  <ul className="list-disc pl-5 text-muted-foreground">
                    {summary.data.comments.slice(0, 20).map((c, i) => <li key={i}>{c}</li>)}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <p className="mt-1 text-muted-foreground">{summary && !summary.ok ? summary.error.message : "No summary available."}</p>
          )}
        </div>
      ))}
      {periods.length === 0 && <p className="text-sm text-muted-foreground">No evaluation periods for this term.</p>}
    </section>
  );
}

export default function FacultySectionEvaluationsPage(props: Parameters<typeof FacultySectionEvaluationsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <FacultySectionEvaluationsPageContent {...props} />
    </Suspense>
  );
}
