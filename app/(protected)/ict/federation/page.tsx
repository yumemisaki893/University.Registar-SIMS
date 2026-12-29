import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { FederationPartnerForm, TransferAgreementForm, VerifyLrnForm } from "@/components/enterprise/forms";

async function IctFederationPageContent() {
  await requireRole("ICT_ADMIN", "ICT_SENIOR", "ADMIN");
  const [partners, transactions, agreements, campuses] = await Promise.all([
    prisma.federationPartner.findMany({ orderBy: { code: "asc" }, include: { campus: { select: { code: true } } } }).catch(() => []),
    prisma.federationTransaction.findMany({ orderBy: { startedAt: "desc" }, take: 50, include: { partner: { select: { code: true } } } }).catch(() => []),
    prisma.transferAgreement.findMany({ orderBy: { createdAt: "desc" }, take: 50, include: { partner: { select: { code: true } } } }).catch(() => []),
    prisma.institutionCampus.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Federation Partners</h1>
      <p className="text-sm text-muted-foreground">Internal campus partners (INTERNAL trust) enable cross-campus enrollment via TransferAgreement. External partners use signed transactions; unconfigured endpoints fail honestly (no fabricated calls). Inbound: <span className="font-mono">/api/federation/v1/lrn/verify</span>, <span className="font-mono">/credential/verify</span>, <span className="font-mono">/transfer-credit/notify</span>, <span className="font-mono">/enrollment/lookup</span> (Phase 9 ApiClient bearer + scopes).</p>
      <FederationPartnerForm campuses={campuses} />
      <TransferAgreementForm partners={partners.map((p) => ({ id: p.id, code: p.code }))} />
      <VerifyLrnForm />
      <div className="space-y-2">
        {partners.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{p.name}</span>
            <Badge variant="outline">{p.code}</Badge>
            <Badge>{p.kind.replace(/_/g, " ")}</Badge>
            <Badge variant="secondary">{p.trustLevel}</Badge>
            <Badge variant={p.isActive ? "default" : "secondary"}>{p.isActive ? "ACTIVE" : "INACTIVE"}</Badge>
            <span className="text-muted-foreground">{p.campus?.code ?? p.institutionName}{p.verificationUrl ? ` · ${p.verificationUrl}` : " · no endpoint configured"}</span>
          </div>
        ))}
      </div>
      <div className="space-y-1">
        <h2 className="font-semibold">Transfer agreements</h2>
        {agreements.map((a) => (
          <p key={a.id} className="text-sm">{a.partner.code}: {a.programCode} ↔ {a.partnerProgramCode} · from {a.effectiveFrom.toISOString().slice(0, 10)}{a.isActive ? "" : " (inactive)"}</p>
        ))}
        {agreements.length === 0 && <p className="text-sm text-muted-foreground">None yet.</p>}
      </div>
      <div className="space-y-1">
        <h2 className="font-semibold">Recent transactions</h2>
        {transactions.map((t) => (
          <p key={t.id} className="font-mono text-xs">{t.startedAt.toISOString().slice(0, 19).replace("T", " ")} · {t.partner.code} · {t.direction} · {t.transactionType} · {t.status}{t.durationMs !== null ? ` · ${t.durationMs}ms` : ""}</p>
        ))}
        {transactions.length === 0 && <p className="text-sm text-muted-foreground">No transactions yet.</p>}
      </div>
    </section>
  );
}

export default function IctFederationPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IctFederationPageContent />
    </Suspense>
  );
}
