import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ContributeSignatureButton } from "@/components/enterprise/forms";
import { verifyMultiSignature } from "@/lib/signatures/multi";

async function MultiSigRequestPageContent({ params }: PageProps<"/signatures/requests/[id]">) {
  const actor = await requireRole("ADMIN", "REGISTRAR", "REGISTRAR_DIRECTOR");
  const { id } = await params;
  const request = await prisma.multiSignatureRequest.findUnique({
    where: { id },
    include: { signatures: { orderBy: { signedAt: "asc" }, include: { user: { select: { name: true, email: true } } } }, signaturePolicy: true },
  }).catch(() => null);
  if (!request) return <p className="text-sm text-destructive">Request not found.</p>;
  const verification = await verifyMultiSignature(request.documentId).catch(() => null);
  const alreadySigned = request.signatures.some((s) => s.signerId === actor.id);
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Multi-Signature Request</h1>
        <Badge>{request.status.replace(/_/g, " ")}</Badge>
        <Badge variant="outline">{request.threshold} required</Badge>
        {verification && <Badge variant={verification.valid ? "default" : "secondary"}>{verification.valid ? "VERIFIED" : `${verification.count}/${verification.threshold ?? "—"} valid`}</Badge>}
      </div>
      <p className="text-sm text-muted-foreground">
        Kind: {request.documentKind.replace(/_/g, " ")} · Expires {request.expiresAt.toISOString().slice(0, 16).replace("T", " ")} · Digest <span className="font-mono text-xs">{request.documentDigest.slice(0, 16)}…</span>
      </p>
      {(request.status === "PENDING" || request.status === "PARTIAL_QUORUM") && !alreadySigned && (
        <ContributeSignatureButton requestId={request.id} digest={request.documentDigest} />
      )}
      <div className="space-y-1">
        {request.signatures.map((s) => (
          <div key={s.id} className="rounded-md border p-2 text-sm">
            <span className="font-medium">{s.user.name ?? s.user.email}</span> <Badge variant="outline">{s.signerRole}</Badge>{" "}
            <span className="text-muted-foreground">{s.signedAt.toISOString().slice(0, 19).replace("T", " ")}</span>
          </div>
        ))}
        {request.signatures.length === 0 && <p className="text-sm text-muted-foreground">No contributions yet.</p>}
      </div>
    </section>
  );
}

export default function MultiSigRequestPage(props: Parameters<typeof MultiSigRequestPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MultiSigRequestPageContent {...props} />
    </Suspense>
  );
}
