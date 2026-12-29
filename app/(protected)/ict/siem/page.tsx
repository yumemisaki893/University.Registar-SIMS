import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { SiemConfigForm, SiemFlushButton } from "@/components/enterprise/forms";
import { listSiemQueue } from "@/lib/siem/actions";
import { drainSiemQueue } from "@/lib/siem/forwarder";

async function IctSiemPageContent() {
  await requireRole("ICT_ADMIN", "ICT_SENIOR", "ADMIN");
  const [configs, queue] = await Promise.all([
    prisma.siemConfiguration.findMany({ orderBy: { code: "asc" } }).catch(() => []),
    listSiemQueue().catch(() => []),
  ]);
  void drainSiemQueue;
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">SIEM Forwarding</h1>
      <p className="text-sm text-muted-foreground">Audit/read/footprint events enqueue inside the same transaction and drain every 5 minutes (cron <span className="font-mono">/api/cron/siem-flush</span>). Payloads carry hashed IPs only — never raw IPs or sensitive fields. After 5 failed attempts events are backed up to Blob. Advisory rulesets ship in <span className="font-mono">siem/rules/</span>.</p>
      <SiemConfigForm />
      <SiemFlushButton />
      <div className="space-y-2">
        {configs.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{c.name}</span>
            <Badge variant="outline">{c.code}</Badge>
            <Badge>{c.protocol}</Badge>
            <Badge variant="secondary">{c.format}</Badge>
            <Badge variant={c.isActive ? "default" : "secondary"}>{c.isActive ? "ACTIVE" : "INACTIVE"}</Badge>
            <span className="text-muted-foreground">{c.endpointUrl}{c.lastFlushAt ? ` · last flush ${c.lastFlushAt.toISOString().slice(0, 16).replace("T", " ")}` : ""}{c.lastError ? ` · last error: ${c.lastError.slice(0, 120)}` : ""}</span>
          </div>
        ))}
        {configs.length === 0 && <p className="text-sm text-muted-foreground">No SIEM configurations — events queue only when a config is active.</p>}
      </div>
      <div className="space-y-1">
        <h2 className="font-semibold">Recent queue</h2>
        {(queue as Array<{ id: string; eventType: string; queuedAt: string; forwardedAt: string | null; attempts: number; lastError: string | null }>).map((q) => (
          <p key={q.id} className="font-mono text-xs">{String(q.queuedAt).slice(0, 19).replace("T", " ")} · {q.eventType} · attempts {q.attempts} · {q.forwardedAt ? "forwarded" : "pending"}{q.lastError ? ` · ${q.lastError.slice(0, 120)}` : ""}</p>
        ))}
        {queue.length === 0 && <p className="text-sm text-muted-foreground">Queue empty.</p>}
      </div>
    </section>
  );
}

export default function IctSiemPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IctSiemPageContent />
    </Suspense>
  );
}
