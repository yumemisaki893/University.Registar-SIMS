import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ContributeSignatureButton, MultiSigInitiateForm } from "@/components/enterprise/forms";
import { listMySignatureQueue } from "@/lib/signatures/multi";

async function SignatureQueuePageContent() {
  const actor = await requireRole("ADMIN", "REGISTRAR", "REGISTRAR_DIRECTOR");
  const [queue, documents] = await Promise.all([
    listMySignatureQueue().catch(() => []),
    prisma.generatedDocument.findMany({ orderBy: { issuedAt: "desc" }, take: 50, select: { id: true, kind: true, verificationCode: true, student: { select: { studentId: true } } } }).catch(() => []),
  ]);
  const mine = (queue as Array<{ id: string; documentId: string; documentKind: string; threshold: number; status: string; documentDigest: string; signatures: unknown[] }>).filter((q) => q.status === "PENDING" || q.status === "PARTIAL_QUORUM");
  void actor;
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Multi-Signature Queue</h1>
      <MultiSigInitiateForm documents={documents.map((d) => ({ id: d.id, label: `${d.kind.replace(/_/g, " ")} · ${d.student.studentId} · ${d.verificationCode}`, kind: d.kind }))} />
      <div className="space-y-2">
        {mine.map((q) => (
          <div key={q.id} className="space-y-2 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{q.documentKind.replace(/_/g, " ")}</span>
              <Badge variant={q.status === "QUORUM_REACHED" ? "default" : "secondary"}>{q.status.replace(/_/g, " ")}</Badge>
              <span className="text-muted-foreground">{q.signatures.length}/{q.threshold} signatures · doc {q.documentId.slice(0, 12)}…</span>
              <ContributeSignatureButton requestId={q.id} digest={q.documentDigest} />
            </div>
          </div>
        ))}
        {mine.length === 0 && <p className="text-sm text-muted-foreground">Nothing awaiting your signature. (Only documents with an ACTIVE SignaturePolicy appear here after initiation.)</p>}
      </div>
    </section>
  );
}

export default function SignatureQueuePage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <SignatureQueuePageContent />
    </Suspense>
  );
}
