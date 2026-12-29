import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { RevokeCredentialButton } from "@/components/phase13/forms";
import { verifyCredentialById } from "@/lib/credentials/issuance";

async function IssuedCredentialDetailPageContent({ params }: PageProps<"/credentials/issued/[id]">) {
  await requireRole("ADMIN", "REGISTRAR");
  const { id } = await params;
  const cred = await prisma.issuedCredential.findUnique({
    where: { id },
    include: {
      credentialDefinition: true,
      student: { select: { studentId: true, firstName: true, lastName: true } },
    },
  });
  if (!cred) return <p className="text-sm text-destructive">Credential not found.</p>;
  const verification = await verifyCredentialById(cred.credentialId).catch(() => null);
  let vcJson = "";
  try {
    const res = await fetch(cred.credentialBlobUrl).catch(() => null);
    if (res?.ok) vcJson = JSON.stringify(await res.json(), null, 2).slice(0, 6000);
  } catch { vcJson = ""; }
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{cred.credentialDefinition.name}</h1>
        <Badge variant={cred.revokedAt ? "destructive" : "default"}>{cred.revokedAt ? "revoked" : verification?.valid === false ? "invalid" : "valid"}</Badge>
        {!cred.revokedAt && <span className="ml-auto"><RevokeCredentialButton credentialId={cred.credentialId} /></span>}
      </div>
      <div className="grid gap-3 rounded-md border p-4 text-sm sm:grid-cols-2">
        <Detail label="Student" value={`${cred.student.lastName}, ${cred.student.firstName} (${cred.student.studentId})`} />
        <Detail label="Credential ID" value={cred.credentialId} mono />
        <Detail label="Issued" value={cred.issuanceDate.toISOString().slice(0, 10)} />
        <Detail label="Expires" value={cred.expirationDate?.toISOString().slice(0, 10) ?? "never"} />
        <Detail label="Status list index" value={cred.revocationListIndex !== null ? `#${cred.revocationListIndex} (${cred.revocationListId})` : "—"} />
        {cred.revokedAt && <Detail label="Revoked" value={`${cred.revokedAt.toISOString().slice(0, 10)} — ${cred.revocationReason ?? ""}`} />}
      </div>
      <div className="flex flex-wrap gap-3 text-sm">
        <a className="underline" href={cred.credentialBlobUrl} download={`${cred.credentialDefinition.code}.json`}>Download VC JSON</a>
        <a className="underline" href={cred.verificationUrl}>Public verification page</a>
        <a className="underline" href={`/api/v1/credentials/${encodeURIComponent(cred.credentialId)}/badge`}>Open Badge JSON</a>
      </div>
      {cred.qrCodeUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cred.qrCodeUrl} alt="QR code linking to credential verification" className="h-40 w-40 rounded-md border" />
      )}
      <div className="rounded-md border p-3 text-sm">
        <p className="font-medium">Add to LinkedIn / wallet</p>
        <p className="text-muted-foreground">Download the VC JSON above and import it, or share the verification URL. Embed: <span className="font-mono text-xs">{`<a href="${cred.verificationUrl}">Verify my credential</a>`}</span></p>
      </div>
      {vcJson && (
        <pre className="max-h-96 overflow-auto rounded-md border bg-muted p-3 text-xs">{vcJson}</pre>
      )}
    </section>
  );
}

function Detail({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={mono ? "break-all font-mono text-xs" : "font-medium"}>{value}</p>
    </div>
  );
}

export default function IssuedCredentialDetailPage(props: Parameters<typeof IssuedCredentialDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IssuedCredentialDetailPageContent {...props} />
    </Suspense>
  );
}
