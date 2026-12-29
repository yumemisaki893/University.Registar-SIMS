import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function ResearchExportsPageContent() {
  await requireRole("INSTITUTIONAL_RESEARCHER", "ADMIN", "REGISTRAR_DIRECTOR", "ICT_SENIOR");
  const rows = await prisma.exportAudit.findMany({ orderBy: { exportedAt: "desc" }, take: 200 }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Export Audit Log</h1>
      <p className="text-sm text-muted-foreground">Every governed export (CSV/JSON, CHED, partner) writes an ExportAudit row — never purged. PII/PHI exports require an approved DataAccessRequest and are rate-limited.</p>
      <div className="space-y-1">
        {rows.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span className="font-mono text-xs">{r.exportedAt.toISOString().slice(0, 19).replace("T", " ")}</span>
            <span className="font-medium">{r.datasetCode}</span>
            <Badge variant="outline">{r.format} → {r.destination}</Badge>
            <Badge variant={r.classification === "PHI" ? "destructive" : r.classification === "PII" ? "secondary" : "outline"}>{r.classification}</Badge>
            {r.containsPii && <Badge variant="secondary">PII</Badge>}
            <span className="text-muted-foreground">{r.rowCount} rows · {r.actorRole}</span>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No governed exports yet.</p>}
      </div>
    </section>
  );
}

export default function ResearchExportsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ResearchExportsPageContent />
    </Suspense>
  );
}
