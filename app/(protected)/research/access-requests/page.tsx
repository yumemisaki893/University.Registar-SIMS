import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { DataAccessRequestForm, DecideAccessButtons } from "@/components/enterprise/forms";

async function ResearchAccessRequestsPageContent() {
  const actor = await requireRole("INSTITUTIONAL_RESEARCHER", "ADMIN", "REGISTRAR_DIRECTOR", "ICT_SENIOR", "DEPARTMENT_HEAD", "DEPARTMENT_ADMIN");
  const [requests, datasets] = await Promise.all([
    prisma.dataAccessRequest.findMany({ orderBy: { createdAt: "desc" }, take: 100 }).catch(() => []),
    prisma.dataDataset.findMany({ orderBy: { code: "asc" }, select: { code: true } }).catch(() => []),
  ]);
  const visible = actor.role === "ADMIN" ? requests : requests.filter((r) => r.requesterId === actor.id);
  const pending = requests.filter((r) => r.status === "PENDING");
  const expired = requests.filter((r) => r.status === "APPROVED" && r.grantExpiresAt && r.grantExpiresAt < new Date());
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Data Access Requests</h1>
      <p className="text-sm text-muted-foreground">Stewards (domain owners) or ADMIN decide. Approved grants are time-boxed (default 7 days); expired grants deny automatically at query/export time.</p>
      <DataAccessRequestForm datasets={datasets} />
      {expired.length > 0 && <p className="rounded-md border border-amber-400 p-2 text-sm text-amber-700 dark:text-amber-300">{expired.length} expired grant(s) no longer authorize access.</p>}
      <div className="space-y-2">
        {(actor.role === "ADMIN" ? pending : []).map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{r.datasetCode}</span>
            <Badge variant="secondary">PENDING</Badge>
            <span className="text-muted-foreground">{r.reason} · {r.intendedUse}</span>
            <DecideAccessButtons requestId={r.id} />
          </div>
        ))}
      </div>
      <div className="space-y-1">
        {visible.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span className="font-medium">{r.datasetCode}</span>
            <Badge variant={r.status === "APPROVED" ? "default" : r.status === "PENDING" ? "secondary" : "destructive"}>{r.status}{r.grantExpiresAt ? ` until ${r.grantExpiresAt.toISOString().slice(0, 10)}` : ""}</Badge>
            <span className="text-muted-foreground">{r.reason}</span>
          </div>
        ))}
        {visible.length === 0 && <p className="text-sm text-muted-foreground">No requests.</p>}
      </div>
    </section>
  );
}

export default function ResearchAccessRequestsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ResearchAccessRequestsPageContent />
    </Suspense>
  );
}
