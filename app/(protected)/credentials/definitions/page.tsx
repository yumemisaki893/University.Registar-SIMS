import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { CredentialDefinitionForm } from "@/components/phase13/forms";

async function CredentialDefinitionsPageContent() {
  await requireRole("ADMIN", "REGISTRAR");
  const rows = await prisma.credentialDefinition.findMany({
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { issuedCredentials: true } } },
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Credential Definitions</h1>
      <CredentialDefinitionForm />
      <div className="space-y-2">
        {rows.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <Link className="font-mono font-medium underline" href={`/credentials/definitions/${d.id}`}>{d.code}</Link>
            <span>{d.name}</span>
            <Badge variant="outline">{d.credentialType}</Badge>
            <span className="text-muted-foreground">{d._count.issuedCredentials} issued{d.validityMonths ? ` · valid ${d.validityMonths}mo` : ""}</span>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No definitions.</p>}
      </div>
    </section>
  );
}

export default function CredentialDefinitionsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CredentialDefinitionsPageContent />
    </Suspense>
  );
}
