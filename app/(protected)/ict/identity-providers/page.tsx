import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { IdentityProviderForm, TestProviderButton } from "@/components/enterprise/forms";

async function IctIdentityProvidersPageContent() {
  await requireRole("ICT_ADMIN", "ICT_SENIOR", "ADMIN");
  const providers = await prisma.identityProvider.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { identityLinks: true } } } }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Identity Providers (SSO)</h1>
      <p className="text-sm text-muted-foreground">OIDC/SAML relying-party sign-in alongside password + magic-link. JIT provisioning defaults to STUDENT; non-STUDENT defaults require ADMIN approval. Secrets are encrypted at rest.</p>
      <IdentityProviderForm />
      <div className="space-y-2">
        {providers.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{p.name}</span>
            <Badge variant="outline">{p.code}</Badge>
            <Badge>{p.protocol}</Badge>
            <Badge variant={p.isActive ? "default" : "secondary"}>{p.isActive ? "ACTIVE" : "INACTIVE"}</Badge>
            <span className="text-muted-foreground">{p.issuerUrl ?? p.samlSsoUrl ?? "—"} · {p._count.identityLinks} links · JIT {p.jitProvisioningEnabled ? `on (${p.jitDefaultRole ?? "STUDENT"})` : "off"}</span>
            <TestProviderButton id={p.id} />
          </div>
        ))}
        {providers.length === 0 && <p className="text-sm text-muted-foreground">No identity providers configured.</p>}
      </div>
    </section>
  );
}

export default function IctIdentityProvidersPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IctIdentityProvidersPageContent />
    </Suspense>
  );
}
