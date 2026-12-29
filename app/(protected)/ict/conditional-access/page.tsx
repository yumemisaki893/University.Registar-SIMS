import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { PolicyToggleButton } from "./policy-toggle";

async function IctConditionalAccessPageContent() {
  await requireRole("ICT_ADMIN", "ICT_SENIOR", "ADMIN");
  const policies = await prisma.conditionalAccessPolicy.findMany({ orderBy: { priority: "asc" } }).catch(() => []);
  const networks = await prisma.trustedNetwork.findMany({ orderBy: { label: "asc" } }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Conditional Access & Trusted Networks</h1>
      <p className="text-sm text-muted-foreground">Zero-trust evaluation runs on sensitive actions via <span className="font-mono">requireRoleWithContext</span>. With no active policies, behaviour is identical to before. BLOCK/DENY_AND_ALERT write DENIED audit rows; REQUIRE_STEP_UP issues a 5-minute EMAIL_OTP challenge (30-minute verification window).</p>
      <div className="space-y-2">
        {policies.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-mono text-xs">#{p.priority}</span>
            <span className="font-medium">{p.name}</span>
            <Badge variant="outline">{p.code}</Badge>
            <Badge variant={p.effect === "ALLOW" ? "default" : p.effect === "REQUIRE_STEP_UP" ? "secondary" : "destructive"}>{p.effect}</Badge>
            <Badge variant={p.isActive ? "default" : "secondary"}>{p.isActive ? "ACTIVE" : "INACTIVE"}</Badge>
            <span className="text-muted-foreground">{JSON.stringify(p.conditionJson).slice(0, 160)}</span>
            <PolicyToggleButton id={p.id} isActive={p.isActive} />
          </div>
        ))}
        {policies.length === 0 && <p className="text-sm text-muted-foreground">No policies.</p>}
      </div>
      <div className="space-y-1">
        <h2 className="font-semibold">Trusted networks</h2>
        {networks.map((n) => (
          <p key={n.id} className="text-sm">{n.label} — <span className="font-mono">{n.cidr}</span> {n.isInternal ? <Badge>INTERNAL</Badge> : <Badge variant="secondary">EXTERNAL</Badge>}</p>
        ))}
      </div>
    </section>
  );
}

export default function IctConditionalAccessPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IctConditionalAccessPageContent />
    </Suspense>
  );
}
