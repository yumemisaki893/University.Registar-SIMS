import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { EthicsApplicationForm } from "@/components/research/forms2";

async function IrbApplicationsPageContent({ searchParams }: PageProps<"/irb/applications">) {
  await requireRole("RESEARCH_DIRECTOR", "IRB_CHAIR", "IRB_MEMBER", "ADMIN", "ICT_SENIOR");
  const sp = await searchParams;
  const status = typeof sp?.status === "string" ? sp.status : undefined;
  const [apps, projects] = await Promise.all([
    prisma.ethicsReviewApplication.findMany({ where: { ...(status ? { status: status as never } : {}) }, orderBy: { submittedAt: "desc" }, take: 100 }).catch(() => []),
    prisma.researchProject.findMany({ orderBy: { title: "asc" }, take: 100, select: { id: true, title: true, code: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">IRB Applications</h1>
      <EthicsApplicationForm projects={projects.map((p) => ({ id: p.id, label: `${p.code} — ${p.title}` }))} />
      <form method="get" className="flex gap-2">
        <select name="status" defaultValue={status ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
          <option value="">All statuses</option>
          {["SUBMITTED", "SCREENED", "ASSIGNED", "UNDER_REVIEW", "MEETING_SCHEDULED", "DECISION_PENDING", "APPROVED", "APPROVED_WITH_CONDITIONS", "DEFERRED", "REJECTED", "SUSPENDED", "TERMINATED", "EXPIRED", "WITHDRAWN"].map((s) => <option key={s}>{s}</option>)}
        </select>
        <button className="h-9 rounded-md bg-primary px-3 text-sm text-primary-foreground" type="submit">Filter</button>
      </form>
      <div className="space-y-2">
        {apps.map((a) => (
          <Link key={a.id} href={`/irb/applications/${a.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{a.title}</span>
            <Badge variant="outline">{a.protocolNumber}</Badge>
            <Badge>{String(a.status).replace(/_/g, " ")}</Badge>
            <span className="text-muted-foreground">{a.reviewType} · {a.riskLevel} risk · {a.participantCount ?? 0} participants · {a.submittedAt.toISOString().slice(0, 10)}</span>
          </Link>
        ))}
        {apps.length === 0 && <p className="text-sm text-muted-foreground">No applications match.</p>}
      </div>
    </section>
  );
}

export default function IrbApplicationsPage(props: Parameters<typeof IrbApplicationsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IrbApplicationsPageContent {...props} />
    </Suspense>
  );
}
