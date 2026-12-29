import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function EteeapApplicationsPageContent({ searchParams }: PageProps<"/eteeap/applications">) {
  await requireRole("CE_ADMINISTRATOR", "ADMIN");
  const sp = await searchParams;
  const status = typeof sp?.status === "string" ? sp.status : undefined;
  const apps = await prisma.eTEEAPApplication.findMany({
    where: { ...(status ? { status: status as never } : {}) },
    orderBy: { submittedAt: "desc" },
    take: 100,
    select: { id: true, applicationNumber: true, applicantName: true, targetProgram: true, status: true, yearsOfWorkExperience: true, submittedAt: true, decisionRecord: { select: { decision: true } } },
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">ETEEAP Applications</h1>
      <form className="flex gap-2" method="get">
        <select name="status" className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" defaultValue={status ?? ""}>
          <option value="">All statuses</option>
          {["APPLICATION", "DOCUMENT_REVIEW", "ASSESSMENT_SCHEDULED", "ASSESSMENT_IN_PROGRESS", "PANEL_DELIBERATION", "DECISION_PENDING", "APPROVED", "REJECTED", "CONDITIONAL", "APPROVAL_WITHDRAWN"].map((s) => <option key={s}>{s}</option>)}
        </select>
        <button className="h-9 rounded-md bg-primary px-3 text-sm text-primary-foreground" type="submit">Filter</button>
      </form>
      <div className="space-y-2">
        {apps.map((a) => (
          <Link key={a.id} href={`/eteeap/applications/${a.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{a.applicantName}</span>
            <Badge variant="outline">{a.applicationNumber}</Badge>
            <Badge>{a.status.replace(/_/g, " ")}</Badge>
            {a.decisionRecord && <Badge variant="secondary">{a.decisionRecord.decision.replace(/_/g, " ")}</Badge>}
            <span className="text-muted-foreground">{a.targetProgram} · {a.yearsOfWorkExperience}y exp · {a.submittedAt.toISOString().slice(0, 10)}</span>
          </Link>
        ))}
        {apps.length === 0 && <p className="text-sm text-muted-foreground">No applications match.</p>}
      </div>
    </section>
  );
}

export default function EteeapApplicationsPage(props: Parameters<typeof EteeapApplicationsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <EteeapApplicationsPageContent {...props} />
    </Suspense>
  );
}
