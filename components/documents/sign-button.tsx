"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signDocument, revokeSignature } from "@/lib/signatures/sign";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

export function SignButton({ documentId, signed }: { documentId: string; signed: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  if (signed) return <Badge>Signed (Ed25519)</Badge>;

  return (
    <Button
      size="sm" variant="outline" disabled={busy}
      onClick={async () => {
        setBusy(true);
        const res = await signDocument(documentId);
        setBusy(false);
        if (res.ok) { toast.success("Document signed"); router.refresh(); }
        else toast.error(res.error.message);
      }}
    >
      {busy ? "Signing…" : "Sign"}
    </Button>
  );
}

export function RevokeSignatureButton({ signatureId }: { signatureId: string }) {
  const router = useRouter();
  return (
    <Button
      size="sm" variant="ghost"
      onClick={async () => {
        const reason = window.prompt("Revocation reason (required, audited)");
        if (!reason?.trim()) return;
        const res = await revokeSignature(signatureId, reason);
        if (res.ok) { toast.success("Signature revoked"); router.refresh(); }
        else toast.error(res.error.message);
      }}
    >
      Revoke signature
    </Button>
  );
}
