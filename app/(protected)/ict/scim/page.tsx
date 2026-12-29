import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { RotateScimButton, ScimConfigForm } from "@/components/enterprise/forms";
import { listScimLogs } from "@/lib/identity/actions";

async function IctScimPageContent() {
  await requireRole("ICT_ADMIN", "ICT_SENIOR", "ADMIN");
  const [configs, logs] = await Promise.all([
    prisma.scimConfiguration.findMany({ orderBy: { createdAt: "desc" }, include: { _count: { select: { syncLogs: true } } } }).catch(() => []),
    listScimLogs().catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">SCIM Provisioning</h1>
      <p className="text-sm text-muted-foreground">Endpoints: <span className="font-mono">/api/scim/v2/{"{basePath}"}/Users</span> and <span className="font-mono">/Groups</span>. Bearer-token authenticated (hashed at rest), rate-limited 1000/min, every call logged. SCIM deactivation revokes roles/scopes and forces logout; SCIM cannot override ADMIN-granted assignments.</p>
      <ScimConfigForm />
      <div className="space-y-2">
        {configs.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{c.providerName}</span>
            <Badge variant="outline">/{c.basePath}</Badge>
            <Badge variant={c.isActive ? "default" : "secondary"}>{c.isActive ? "ACTIVE" : "INACTIVE"}</Badge>
            <span className="text-muted-foreground">{c._count.syncLogs} sync events{c.lastSyncAt ? ` · last ${c.lastSyncAt.toISOString().slice(0, 16).replace("T", " ")} (${c.lastSyncStatus ?? "—"})` : ""}</span>
            <RotateScimButton configurationId={c.id} />
          </div>
        ))}
        {configs.length === 0 && <p className="text-sm text-muted-foreground">No SCIM configurations.</p>}
      </div>
      <div className="space-y-1">
        <h2 className="font-semibold">Recent sync log</h2>
        {(logs as Array<{ id: string; operation: string; resourceId: string; status: string; occurredAt: string }>).slice(0, 50).map((l) => (
          <p key={l.id} className="font-mono text-xs">{String(l.occurredAt).slice(0, 19).replace("T", " ")} · {l.operation} · {l.resourceId.slice(0, 16)} · {l.status}</p>
        ))}
      </div>
    </section>
  );
}

export default function IctScimPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IctScimPageContent />
    </Suspense>
  );
}
