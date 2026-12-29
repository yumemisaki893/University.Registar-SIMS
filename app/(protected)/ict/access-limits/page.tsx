import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { AccessLimitForm } from "@/components/governance/forms";
import { listAccessLimits, listAccessViolations } from "@/lib/governance/accounts";
import { DEFAULT_ACCESS_LIMITS } from "@/lib/governance/rate-limits";

async function IctAccessLimitsPageContent() {
  await requireRole("ICT_ADMIN", "ICT_SENIOR", "ADMIN");
  const [limits, violations, users, departments, campuses] = await Promise.all([
    listAccessLimits().catch(() => []),
    listAccessViolations().catch(() => []),
    prisma.user.findMany({ orderBy: { email: "asc" }, take: 200, select: { id: true, email: true, role: true } }).catch(() => []),
    prisma.department.findMany({ orderBy: { name: "asc" }, select: { id: true, code: true } }).catch(() => []),
    prisma.institutionCampus.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Access Limits & Violations</h1>
      <div className="rounded-md border p-4 text-sm">
        <h2 className="font-semibold">Defaults (24h windows unless noted)</h2>
        {Object.entries(DEFAULT_ACCESS_LIMITS).map(([action, v]) => <p key={action}>{action}: {v.maxCount} / {v.windowMinutes}m</p>)}
        <p className="mt-1 text-muted-foreground">Medical reads capped at 50/day for everyone including ADMIN — raise only via an explicit audited override row below.</p>
      </div>
      <AccessLimitForm
        users={users.map((u) => ({ id: u.id, label: `${u.email} (${u.role})` }))}
        departments={departments}
        campuses={campuses}
      />
      <div className="space-y-1">
        <h2 className="font-semibold">Configured limits</h2>
        {(limits as Array<{ id: string; actionType: string; maxCount: number; windowMinutes: number; userId: string | null; role: string | null; isActive: boolean }>).map((l) => (
          <p key={l.id} className="text-sm">{l.actionType}: max {l.maxCount}/{l.windowMinutes}m{l.userId ? " · user-specific" : l.role ? ` · role ${l.role}` : ""} <Badge variant={l.isActive ? "default" : "secondary"}>{l.isActive ? "ACTIVE" : "INACTIVE"}</Badge></p>
        ))}
        {limits.length === 0 && <p className="text-sm text-muted-foreground">Defaults only.</p>}
      </div>
      <div className="space-y-1">
        <h2 className="font-semibold">Recent violations</h2>
        {(violations as Array<{ id: string; userId: string; actionType: string; countInWindow: number; maxAllowed: number; attemptedAt: string }>).slice(0, 50).map((v) => (
          <p key={v.id} className="font-mono text-xs">{String(v.attemptedAt).slice(0, 19).replace("T", " ")} · {v.actionType} · {v.countInWindow}/{v.maxAllowed} · user {v.userId.slice(0, 8)}…</p>
        ))}
        {violations.length === 0 && <p className="text-sm text-muted-foreground">None.</p>}
      </div>
    </section>
  );
}

export default function IctAccessLimitsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IctAccessLimitsPageContent />
    </Suspense>
  );
}
