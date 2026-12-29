import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { LmsSyncButtons } from "@/components/phase13/forms";

async function LmsIntegrationDetailPageContent({ params }: PageProps<"/admin/lms/[id]">) {
  await requireRole("ADMIN", "LMS_INTEGRATION_ADMIN");
  const { id } = await params;
  const integration = await prisma.lmsIntegration.findUnique({
    where: { id },
    include: {
      mappings: { include: { section: { include: { subject: true } } } },
      syncLogs: { orderBy: { startedAt: "desc" }, take: 20 },
      webhookEvents: { orderBy: { createdAt: "desc" }, take: 20 },
    },
  });
  if (!integration) return <p className="text-sm text-destructive">Integration not found.</p>;
  const sections = await prisma.section.findMany({
    where: { isActive: true },
    include: { subject: { select: { code: true } }, term: { select: { code: true } } },
    take: 100,
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{integration.name}</h1>
        <Badge variant="outline">{integration.provider}</Badge>
        <Badge variant={integration.syncEnabled ? "default" : "secondary"}>{integration.syncEnabled ? "sync on" : "sync off"}</Badge>
        <span className="text-sm text-muted-foreground">{integration.baseUrl}</span>
      </div>
      <p className="text-sm text-muted-foreground">Webhook URL: <span className="font-mono">/api/lms/webhooks/{integration.id}</span> (HMAC-SHA256 signature in `x-lms-signature`).</p>
      <LmsSyncButtons integrationId={integration.id} sections={sections.map((s) => ({ id: s.id, label: `${s.subject.code} ${s.sectionCode} (${s.term.code})` }))} />
      <div className="rounded-md border p-3 text-sm">
        <p className="font-medium">Mappings ({integration.mappings.length})</p>
        {integration.mappings.map((m) => (
          <p key={m.id}>{m.section.subject.code} {m.section.sectionCode} → {m.lmsCourseName} [{m.lmsCourseId}]</p>
        ))}
        {integration.mappings.length === 0 && <p className="text-muted-foreground">No mappings yet.</p>}
      </div>
      <div className="rounded-md border p-3 text-sm">
        <p className="font-medium">Sync logs</p>
        {integration.syncLogs.map((l) => (
          <p key={l.id} className="border-b py-1 last:border-0">{l.syncType} · {l.status} · {l.recordsProcessed} processed / {l.recordsFailed} failed · {l.startedAt.toISOString().slice(0, 16).replace("T", " ")}</p>
        ))}
        {integration.syncLogs.length === 0 && <p className="text-muted-foreground">No syncs yet.</p>}
      </div>
      {integration.webhookEvents.length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Recent webhooks</p>
          {integration.webhookEvents.map((w) => (
            <p key={w.id} className="border-b py-1 last:border-0">{w.eventType} · {w.eventId} · {w.processedAt?.toISOString().slice(0, 16).replace("T", " ")}</p>
          ))}
        </div>
      )}
    </section>
  );
}

export default function LmsIntegrationDetailPage(props: Parameters<typeof LmsIntegrationDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <LmsIntegrationDetailPageContent {...props} />
    </Suspense>
  );
}
