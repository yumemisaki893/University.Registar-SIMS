import { Suspense } from "react";
import { requireUser } from "@/lib/auth/guards";
import { getMyDocuments } from "@/lib/documents/actions";
import { Badge } from "@/components/ui/badge";
import { DownloadPdfButton, RequestDocumentForm } from "@/components/documents/my-documents-client";
import { CopyLinkButton } from "@/components/verify/copy-link";

async function MyDocumentsPageContent() {
  const actor = await requireUser();
  const res = await getMyDocuments();
  const docs = res.ok ? (res.data as Record<string, unknown>[]) : [];

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">My Documents</h1>
      {actor.role === "STUDENT" && <RequestDocumentForm />}
      <div className="space-y-2">
        {docs.map((d) => {
          const revoked = Boolean(d.revokedAt);
          return (
            <div key={String(d.id)} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
              <Badge variant={revoked ? "destructive" : "outline"}>{String(d.kind).replace(/_/g, " ")}</Badge>
              {revoked && <Badge variant="destructive">REVOKED</Badge>}
              <span className="text-muted-foreground">
                Issued {String(d.issuedAt).slice(0, 10)}{d.purpose ? ` · ${String(d.purpose)}` : ""}
                {revoked && d.revokeReason ? ` · ${String(d.revokeReason)}` : ""}
              </span>
              <span className="ml-auto inline-flex items-center gap-2">
                <CopyLinkButton url={String(d.verificationUrl)} />
                {!revoked && <DownloadPdfButton documentId={String(d.id)} filename={`${String(d.kind).toLowerCase()}.pdf`} />}
              </span>
            </div>
          );
        })}
        {docs.length === 0 && <p className="text-sm text-muted-foreground">No documents issued yet. Request one above.</p>}
      </div>
    </section>
  );
}

export default function MyDocumentsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyDocumentsPageContent />
    </Suspense>
  );
}
