import { Suspense } from "react";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { evaluateStackableCredentials } from "@/lib/credentials/issuance";

async function MyCredentialsPageContent() {
  const actor = await requireUser();
  const me = actor.role === "STUDENT"
    ? await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } })
    : null;
  const studentId = me?.linkedStudentId ?? null;
  if (!studentId) return <p className="text-sm text-muted-foreground">No linked student record.</p>;
  const [creds, stackable] = await Promise.all([
    prisma.issuedCredential.findMany({
      where: { studentId },
      orderBy: { issuanceDate: "desc" },
      include: { credentialDefinition: { select: { name: true, code: true, description: true } } },
    }).catch(() => []),
    evaluateStackableCredentials(studentId).catch(() => ({ eligibleFor: [] as string[], notified: false })),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">My Credentials</h1>
      {stackable.eligibleFor.length > 0 && (
        <div className="rounded-md border border-green-600/40 p-3 text-sm">
          <p className="font-medium">You are eligible for the next stackable credential.</p>
          <p className="text-muted-foreground">You hold all prerequisites. Contact the Registrar to claim it.</p>
        </div>
      )}
      <div className="space-y-3">
        {creds.map((c) => (
          <div key={c.id} className="space-y-2 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{c.credentialDefinition.name}</span>
              <Badge variant="outline">{c.credentialDefinition.code}</Badge>
              <Badge variant={c.revokedAt ? "destructive" : "default"}>{c.revokedAt ? "revoked" : "valid"}</Badge>
              <span className="text-muted-foreground">issued {c.issuanceDate.toISOString().slice(0, 10)}{c.expirationDate ? ` · expires ${c.expirationDate.toISOString().slice(0, 10)}` : ""}</span>
            </div>
            <p className="text-muted-foreground">{c.credentialDefinition.description}</p>
            <div className="flex flex-wrap items-center gap-3">
              <a className="underline" href={c.credentialBlobUrl} download={`${c.credentialDefinition.code}.json`}>Download VC (JSON)</a>
              <a className="underline" href={c.verificationUrl}>Verification page</a>
              <a className="underline" href={`/api/v1/credentials/${encodeURIComponent(c.credentialId)}/badge`}>Open Badge</a>
              {c.qrCodeUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.qrCodeUrl} alt="Credential verification QR code" className="h-24 w-24 rounded border" />
              )}
            </div>
            <p className="text-xs text-muted-foreground">Import the downloaded JSON into your wallet or LinkedIn (Licenses &amp; Certifications → add credential by file where supported).</p>
          </div>
        ))}
        {creds.length === 0 && <p className="text-sm text-muted-foreground">No credentials earned yet.</p>}
      </div>
    </section>
  );
}

export default function MyCredentialsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyCredentialsPageContent />
    </Suspense>
  );
}
