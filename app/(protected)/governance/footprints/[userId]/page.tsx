import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { FootprintExportButton } from "@/components/governance/forms";
import { getActorFootprint } from "@/lib/governance/footprints";
import { accessLimitUsage } from "@/lib/governance/rate-limits";

const TABS = ["All", "Mutations", "Reads", "Logins", "Footprint Views"] as const;

async function FootprintDetailPageContent({ params, searchParams }: PageProps<"/governance/footprints/[userId]">) {
  const actor = await requireRole("ICT_ADMIN", "ICT_SENIOR", "REGISTRAR_DIRECTOR", "ADMIN", "DEPARTMENT_ADMIN", "DEPARTMENT_HEAD", "DEPARTMENT_REGISTRAR", "FACULTY", "STUDENT", "OBSERVER");
  const { userId } = await params;
  const sp = await searchParams;
  const tab = typeof sp?.tab === "string" ? sp.tab : "All";
  const page = Number(typeof sp?.page === "string" ? sp.page : "1") || 1;
  const result = await getActorFootprint(userId, { page, pageSize: 25 }).catch(() => null);
  if (!result?.ok) {
    return (
      <section className="space-y-3">
        <h1 className="text-xl font-semibold">Footprint access denied</h1>
        <p className="text-sm text-destructive">{result && !result.ok ? result.error.message : "Footprint could not be loaded."}</p>
        <p className="text-xs text-muted-foreground">This attempt was written to the read-access log (outcome DENIED).</p>
      </section>
    );
  }
  const usage = await accessLimitUsage(actor, "footprint.view").catch(() => null);
  const target = result.data.target as { name: string | null; email: string; role: string; classification: string };
  const allRows = result.data.rows;
  const filtered = allRows.filter((r) => {
    if (tab === "Mutations") return r.kind === "MUTATION";
    if (tab === "Reads") return r.kind === "READ" || r.kind === "PROFILE_VIEWED";
    if (tab === "Logins") return /login|logout/i.test(r.action);
    if (tab === "Footprint Views") return r.kind === "FOOTPRINT_VIEW";
    return true;
  });
  const userRow = await prisma.user.findUnique({ where: { id: userId }, select: { departmentScopes: { where: { isActive: true }, include: { department: { select: { code: true } }, campus: { select: { code: true } } } } } }).catch(() => null);
  const scopeLabel = userRow?.departmentScopes.map((s) => `${s.department.code}${s.campus ? ` · ${s.campus.code}` : ""}`).join(", ") || "—";
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{target.name ?? target.email}</h1>
        <Badge variant="outline">{target.role}</Badge>
        <Badge variant="secondary">{target.classification.replace(/_/g, " ")}</Badge>
        <span className="text-sm text-muted-foreground">{scopeLabel}</span>
        <FootprintExportButton targetUserId={userId} />
      </div>
      {usage && usage.pct >= 90 && <p className="rounded-md border border-amber-400 p-2 text-sm text-amber-700 dark:text-amber-300">Access-limit warning: footprint.view usage {usage.used}/{usage.max} ({usage.pct}%) in the current window.</p>}
      <nav className="flex flex-wrap gap-2 text-sm">
        {TABS.map((t) => <Link key={t} href={`/governance/footprints/${userId}?tab=${encodeURIComponent(t)}`} className={tab === t ? "font-semibold underline" : "underline"}>{t}</Link>)}
      </nav>
      <div className="space-y-1">
        {filtered.map((r, i) => (
          <details key={i} className="rounded-md border p-2 text-sm">
            <summary className="cursor-pointer">
              <span className="font-mono text-xs">{r.at.slice(0, 19).replace("T", " ")}</span>{" "}
              <Badge variant="outline">{r.kind}</Badge> <span className="font-medium">{r.action}</span>{" "}
              <span className="text-muted-foreground">{r.entityType ?? ""}{r.entityId ? ` · ${String(r.entityId).slice(0, 12)}…` : ""}{r.actorRole ? ` · ${r.actorRole}` : ""}{r.outcome ? ` · ${r.outcome}` : ""}</span>
            </summary>
            {r.detail !== undefined && r.detail !== null && (
              <pre className="mt-1 overflow-auto rounded bg-muted p-2 text-xs">{JSON.stringify(r.detail, null, 2)}</pre>
            )}
          </details>
        ))}
        {filtered.length === 0 && <p className="text-sm text-muted-foreground">No rows in this view.</p>}
      </div>
      <p className="text-sm text-muted-foreground">{result.data.total} rows · page {result.data.page}</p>
    </section>
  );
}

export default function FootprintDetailPage(props: Parameters<typeof FootprintDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <FootprintDetailPageContent {...props} />
    </Suspense>
  );
}
