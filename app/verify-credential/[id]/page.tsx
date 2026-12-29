import { Suspense } from "react";
import { verifyCredentialById } from "@/lib/credentials/issuance";
import { Badge } from "@/components/ui/badge";

async function VerifyCredentialPageContent({ params }: PageProps<"/verify-credential/[id]">) {
  const { id } = await params;
  const credentialId = decodeURIComponent(id);
  const result = await verifyCredentialById(credentialId);
  return (
    <main className="mx-auto max-w-md space-y-4 p-6 py-16">
      <h1 className="text-center text-2xl font-semibold">Credential Verification</h1>
      <div className={`rounded-md border p-6 text-center ${result.valid ? "border-green-600/50" : "border-destructive/60"}`} role="status">
        {result.valid ? (
          <>
            <p className="text-3xl font-bold text-green-600 dark:text-green-400">Valid</p>
            <p className="mt-1 text-sm text-muted-foreground">This credential is authentic, unexpired, and not revoked.</p>
          </>
        ) : (
          <>
            <p className="text-3xl font-bold text-destructive">{result.reason === "revoked" ? "Revoked" : "Invalid"}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {result.reason === "revoked" && result.revokedAt
                ? `Revoked on ${result.revokedAt.slice(0, 10)}.`
                : `Reason: ${result.reason ?? "unknown"}.`}
            </p>
          </>
        )}
      </div>
      <dl className="space-y-2 rounded-md border p-4 text-sm">
        {result.issuer && <div className="flex justify-between"><dt className="text-muted-foreground">Issuer</dt><dd className="font-medium">{result.issuer}</dd></div>}
        {result.achievement && <div className="flex justify-between"><dt className="text-muted-foreground">Achievement</dt><dd className="font-medium">{result.achievement}</dd></div>}
        {result.subject && <div className="flex justify-between"><dt className="text-muted-foreground">Subject</dt><dd className="font-medium">{result.subject}</dd></div>}
        {result.expirationDate && <div className="flex justify-between"><dt className="text-muted-foreground">Expired</dt><dd>{result.expirationDate.slice(0, 10)}</dd></div>}
        <div className="flex justify-between"><dt className="text-muted-foreground">Credential ID</dt><dd className="max-w-[60%] truncate font-mono text-xs">{credentialId}</dd></div>
      </dl>
      <p className="text-center text-xs text-muted-foreground">
        Verification uses the issuer&apos;s published Ed25519 key (DID document) and the public
        Bitstring Status List — no account or callback to the institution is required.
      </p>
      <p className="text-center"><Badge variant="outline">W3C VC 2.0 · Open Badges 3.0</Badge></p>
    </main>
  );
}

export default function VerifyCredentialPage(props: Parameters<typeof VerifyCredentialPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <VerifyCredentialPageContent {...props} />
    </Suspense>
  );
}
