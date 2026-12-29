import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function CredentialsDashboardPageContent() {
  await requireRole("ADMIN", "REGISTRAR", "QUALITY_ASSURANCE_OFFICER");
  const [definitions, issued, revoked, list] = await Promise.all([
    prisma.credentialDefinition.count({ where: { isActive: true } }).catch(() => 0),
    prisma.issuedCredential.count().catch(() => 0),
    prisma.issuedCredential.count({ where: { revokedAt: { not: null } } }).catch(() => 0),
    prisma.revocationList.findFirst({ where: { status: "ACTIVE" }, orderBy: { createdAt: "desc" } }).catch(() => null),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Digital Credentials</h1>
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{definitions}</p><p className="text-sm text-muted-foreground">Active definitions</p></div>
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{issued}</p><p className="text-sm text-muted-foreground">Credentials issued</p></div>
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{revoked}</p><p className="text-sm text-muted-foreground">Revoked</p></div>
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{list ? `${list.usedEntries}/${list.totalEntries}` : "—"}</p><p className="text-sm text-muted-foreground">Revocation list slots used</p></div>
      </div>
      <p className="text-sm text-muted-foreground">Credentials are W3C Verifiable Credentials (VC 2.0) signed with Ed25519 and verifiable offline via the published DID/JWKS and Bitstring Status List. No callback to the institution is required.</p>
      <div className="flex flex-wrap gap-2 text-sm">
        <Link href="/credentials/definitions" className="rounded-md border px-3 py-1.5 hover:bg-accent">Definitions</Link>
        <Link href="/credentials/issued" className="rounded-md border px-3 py-1.5 hover:bg-accent">Issued credentials</Link>
        <Link href="/my-credentials" className="rounded-md border px-3 py-1.5 hover:bg-accent">My credentials</Link>
        <Badge variant="outline">DID: /.well-known/did.json</Badge>
      </div>
    </section>
  );
}

export default function CredentialsDashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CredentialsDashboardPageContent />
    </Suspense>
  );
}
