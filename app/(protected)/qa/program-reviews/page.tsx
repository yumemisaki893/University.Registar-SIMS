import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ProgramReviewActions, ProgramReviewForm } from "@/components/qa/forms";
import { getProgramsForChair } from "@/lib/qa/assignments";
import { generateProgramReviewDataPack } from "@/lib/qa/program-review";

async function ProgramReviewsPageContent({ searchParams }: PageProps<"/qa/program-reviews">) {
  const user = await requireRole("ADMIN", "QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "REGISTRAR");
  const sp = await searchParams;
  const faculty = await prisma.faculty.findFirst({ where: { userId: user.id }, select: { id: true } }).catch(() => null);
  const chairPrograms = user.role === "PROGRAM_CHAIR" && faculty ? await getProgramsForChair(faculty.id) : null;
  const packProgram = typeof sp?.packProgram === "string" ? sp.packProgram : undefined;
  const packYear = typeof sp?.packYear === "string" ? sp.packYear : undefined;

  const [reviews, programs] = await Promise.all([
    prisma.programReview.findMany({
      where: chairPrograms ? { program: { in: chairPrograms } } : {},
      orderBy: { createdAt: "desc" }, take: 50,
    }).catch(() => []),
    prisma.student.findMany({ select: { program: true }, distinct: ["program"] }).catch(() => []),
  ]);
  const programList = [...new Set(programs.map((p) => p.program))].sort();
  const pack = packProgram && packYear ? await generateProgramReviewDataPack(packProgram, packYear).catch(() => null) : null;
  const isQA = user.role === "ADMIN" || user.role === "QUALITY_ASSURANCE_OFFICER";

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Program Reviews</h1>
      {isQA && <ProgramReviewForm programs={programList} />}
      <form method="get" className="flex flex-wrap items-end gap-2 rounded-md border p-3">
        <p className="w-full text-sm font-medium">Generate data pack</p>
        <label className="block space-y-1 text-sm">Program<select name="packProgram" required className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">{programList.map((p) => <option key={p}>{p}</option>)}</select></label>
        <label className="block space-y-1 text-sm">Academic year<input name="packYear" required placeholder="2026-2027" className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" /></label>
        <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Generate</button>
      </form>
      {pack && (
        <pre className="max-h-96 overflow-auto rounded-md border bg-muted p-3 text-xs">{JSON.stringify(pack, null, 2)}</pre>
      )}
      <div className="space-y-3">
        {reviews.map((r) => {
          const recs = (r.recommendationsJson as { area?: string }[] | null) ?? [];
          return (
            <div key={r.id} className="space-y-2 rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{r.program}</span>
                <Badge variant="outline">{r.reviewType}</Badge>
                <Badge>{r.status.replace(/_/g, " ")}</Badge>
                <span className="text-muted-foreground">{r.academicYear} · {recs.length} recommendations</span>
                {r.reportBlobUrl && <a className="underline" href={r.reportBlobUrl}>Report</a>}
                {r.actionPlanBlobUrl && <a className="underline" href={r.actionPlanBlobUrl}>Action plan</a>}
              </div>
              {r.reportSummary && <p className="text-muted-foreground">{r.reportSummary}</p>}
              <ProgramReviewActions reviewId={r.id} />
            </div>
          );
        })}
        {reviews.length === 0 && <p className="text-sm text-muted-foreground">No program reviews.</p>}
      </div>
    </section>
  );
}

export default function ProgramReviewsPage(props: Parameters<typeof ProgramReviewsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ProgramReviewsPageContent {...props} />
    </Suspense>
  );
}
