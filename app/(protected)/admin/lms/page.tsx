import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { LmsConfigureForm, LmsMapForm } from "@/components/phase13/forms";

async function LmsAdminPageContent() {
  await requireRole("ADMIN", "LMS_INTEGRATION_ADMIN");
  const [integrations, mappings, sections, logs] = await Promise.all([
    prisma.lmsIntegration.findMany({ orderBy: { createdAt: "desc" }, include: { _count: { select: { mappings: true, syncLogs: true } } } }).catch(() => []),
    prisma.lmsCourseMapping.findMany({ take: 50, include: { section: { include: { subject: true, term: { select: { code: true } } } }, lmsIntegration: { select: { name: true } } } }).catch(() => []),
    prisma.section.findMany({ where: { isActive: true }, include: { subject: { select: { code: true } }, term: { select: { code: true } } }, take: 100 }).catch(() => []),
    prisma.lmsSyncLog.findMany({ orderBy: { startedAt: "desc" }, take: 20, include: { lmsIntegration: { select: { name: true } } } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">LMS Integrations</h1>
      <p className="text-sm text-muted-foreground">The LMS is downstream: grades flow out for visibility; imports create pre-fill only — Phase 6 remains authoritative.</p>
      <LmsConfigureForm />
      <LmsMapForm
        integrations={integrations.map((i) => ({ id: i.id, label: `${i.provider} — ${i.name}` }))}
        sections={sections.map((s) => ({ id: s.id, label: `${s.subject.code} ${s.sectionCode} (${s.term.code})` }))}
      />
      <div className="space-y-2">
        {integrations.map((i) => (
          <div key={i.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <Link className="font-medium underline" href={`/admin/lms/${i.id}`}>{i.name}</Link>
            <Badge variant="outline">{i.provider}</Badge>
            <Badge variant={i.syncEnabled ? "default" : "secondary"}>{i.syncEnabled ? "sync on" : "sync off"}</Badge>
            {i.lastSyncStatus && <Badge variant="outline">last: {i.lastSyncStatus} {i.lastSyncAt?.toISOString().slice(0, 10)}</Badge>}
            <span className="text-muted-foreground">{i._count.mappings} mappings · {i._count.syncLogs} sync runs</span>
          </div>
        ))}
        {integrations.length === 0 && <p className="text-sm text-muted-foreground">No integrations configured.</p>}
      </div>
      {mappings.length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Course mappings</p>
          {mappings.map((m) => (
            <p key={m.id} className="border-b py-1 last:border-0">{m.section.subject.code} {m.section.sectionCode} ({m.section.term.code}) → {m.lmsCourseName} [{m.lmsCourseId}] via {m.lmsIntegration.name}</p>
          ))}
        </div>
      )}
      {logs.length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Recent syncs</p>
          {logs.map((l) => (
            <p key={l.id} className="border-b py-1 last:border-0">{l.lmsIntegration.name} · {l.syncType} · {l.status} · {l.recordsProcessed} processed / {l.recordsFailed} failed</p>
          ))}
        </div>
      )}
    </section>
  );
}

export default function LmsAdminPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <LmsAdminPageContent />
    </Suspense>
  );
}
