import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SignButton, RevokeSignatureButton } from "@/components/documents/sign-button";

async function DocumentTemplatesPageContent() {
  await requireRole("ADMIN", "REGISTRAR");
  const [templates, counts, issued] = await Promise.all([
    prisma.documentTemplate.findMany({ orderBy: [{ kind: "asc" }, { createdAt: "desc" }] }),
    prisma.generatedDocument.groupBy({ by: ["templateId"], _count: { _all: true } }),
    prisma.generatedDocument.findMany({
      orderBy: { issuedAt: "desc" }, take: 30,
      include: { student: { select: { studentId: true, lastName: true, firstName: true } } },
    }),
  ]);
  const sigs = issued.length
    ? await prisma.digitalSignature.findMany({ where: { documentKind: "GENERATED_DOCUMENT", documentId: { in: issued.map((d) => d.id) }, revokedAt: null }, select: { id: true, documentId: true } })
    : [];
  const sigByDoc = new Map(sigs.map((s) => [s.documentId, s.id]));
  const countBy = new Map(counts.map((c) => [c.templateId, c._count._all]));

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Document Templates</h1>
        <span className="inline-flex gap-2">
          <Button asChild variant="outline"><Link href="/admin/documents/issue">Issue document</Link></Button>
          <Button asChild><Link href="/admin/documents/new">New template</Link></Button>
        </span>
      </div>
      <div className="space-y-2">
        {templates.map((t) => (
          <div key={t.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{t.name}</span>
            <Badge variant="outline">{t.kind.replace(/_/g, " ")}</Badge>
            {t.isDefault && <Badge>default</Badge>}
            {!t.isActive && <Badge variant="destructive">inactive</Badge>}
            <span className="text-muted-foreground">{t.pageCount} page(s) · {t.pageWidthPx}×{t.pageHeightPx} · {countBy.get(t.id) ?? 0} issued</span>
          </div>
        ))}
        {templates.length === 0 && <p className="text-sm text-muted-foreground">No document templates yet.</p>}
      </div>

      <div className="space-y-2">
        <h2 className="font-semibold">Recently issued</h2>
        {issued.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <Badge variant="outline">{d.kind.replace(/_/g, " ")}</Badge>
            {d.revokedAt && <Badge variant="destructive">REVOKED</Badge>}
            <span>{d.student.lastName}, {d.student.firstName} ({d.student.studentId})</span>
            <span className="text-muted-foreground">{d.issuedAt.toISOString().slice(0, 10)} · code {d.verificationCode}</span>
            <span className="ml-auto inline-flex items-center gap-2">
              {!d.revokedAt && <SignButton documentId={d.id} signed={sigByDoc.has(d.id)} />}
              {sigByDoc.get(d.id) && <RevokeSignatureButton signatureId={sigByDoc.get(d.id)!} />}
            </span>
          </div>
        ))}
        {issued.length === 0 && <p className="text-sm text-muted-foreground">Nothing issued yet.</p>}
      </div>
    </section>
  );
}

export default function DocumentTemplatesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <DocumentTemplatesPageContent />
    </Suspense>
  );
}
