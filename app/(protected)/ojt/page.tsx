import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function OjtDashboardPageContent() {
  await requireRole("ADMIN", "OJT_COORDINATOR", "REGISTRAR");
  // eslint-disable-next-line react-hooks/purity -- server component snapshot of now
  const weekAgo = new Date(Date.now() - 7 * 86400000);
  const [active, proposed, atRisk, visits] = await Promise.all([
    prisma.ojtPlacement.count({ where: { status: "ACTIVE" } }).catch(() => 0),
    prisma.ojtPlacement.count({ where: { status: "PROPOSED" } }).catch(() => 0),
    prisma.ojtPlacement.findMany({
      where: { status: "ACTIVE" },
      include: { dailyLogs: { where: { logDate: { gte: weekAgo } }, select: { id: true } }, ojtProgram: { select: { name: true } } },
      take: 100,
    }).catch(() => []),
    prisma.ojtSiteVisit.count({ where: { visitDate: { gte: new Date() } } }).catch(() => 0),
  ]);
  const atRiskList = atRisk.filter((p) => p.dailyLogs.length === 0);
  const behind = atRisk.filter((p) => p.startDate && p.completedHours < p.expectedHours * 0.5);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">OJT / Internships</h1>
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{active}</p><p className="text-sm text-muted-foreground">Active placements</p></div>
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{proposed}</p><p className="text-sm text-muted-foreground">Pending approvals</p></div>
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{atRiskList.length}</p><p className="text-sm text-muted-foreground">At-risk (no logs 7d)</p></div>
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{visits}</p><p className="text-sm text-muted-foreground">Site visits recorded</p></div>
      </div>
      {(atRiskList.length > 0 || behind.length > 0) && (
        <div className="rounded-md border border-destructive/40 p-3 text-sm">
          <p className="font-medium">At-risk placements</p>
          {[...new Set([...atRiskList, ...behind].map((p) => p.id))].map((id) => {
            const p = atRisk.find((x) => x.id === id)!;
            return <p key={id}><Link className="underline" href={`/ojt/placements/${id}`}>{p.ojtProgram.name}</Link> — {p.completedHours}/{p.expectedHours}h{p.dailyLogs.length === 0 ? " · no logs in 7 days" : ""}</p>;
          })}
        </div>
      )}
      <div className="flex flex-wrap gap-2 text-sm">
        {[["/ojt/programs", "Programs"], ["/ojt/companies", "Host companies"], ["/ojt/placements", "Placements"], ["/ojt/site-visits", "Site visits"], ["/my-ojt", "My OJT"], ["/employer/ojt", "Employer view"], ["/faculty/ojt-advising", "Faculty advising"]].map(([href, label]) => (
          <Link key={href} href={href} className="rounded-md border px-3 py-1.5 hover:bg-accent">{label}</Link>
        ))}
      </div>
      <Badge variant="outline">Completion is a hard gate: hours + all final evaluations + no suspension/holds — no override flag</Badge>
    </section>
  );
}

export default function OjtDashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <OjtDashboardPageContent />
    </Suspense>
  );
}
