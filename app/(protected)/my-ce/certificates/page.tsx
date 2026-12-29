import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { resolveMyCEStudent } from "@/lib/continuing/students";

async function MyCECertificatesPageContent() {
  await requireRole("STUDENT", "CE_ADMINISTRATOR", "PRC_LIAISON", "ADMIN");
  const ce = await resolveMyCEStudent().catch(() => null);
  if (!ce) return <p className="text-sm text-muted-foreground">No CE student record linked to your account.</p>;
  const certificates = await prisma.cPDCertificate.findMany({ where: { ceStudentId: ce.id }, orderBy: { issuedAt: "desc" } });
  return (
    <section className="space-y-3">
      <h1 className="text-2xl font-semibold">My CPD Certificates</h1>
      {certificates.map((c) => (
        <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
          <span className="font-medium">{c.certificateNumber}</span>
          <Badge variant={c.revokedAt ? "destructive" : "default"}>{c.revokedAt ? "REVOKED" : "ISSUED"}</Badge>
          <span className="text-muted-foreground">{Number(c.totalUnits)} units · {c.prcProfession} · issued {c.issuedAt.toISOString().slice(0, 10)}</span>
          <a className="underline" href={c.certificateBlobUrl} target="_blank" rel="noreferrer">Download PDF</a>
          <a className="underline" href={c.verificationUrl} target="_blank" rel="noreferrer">Verify (signed)</a>
          <span className="text-muted-foreground">Code: {c.verificationCode}</span>
        </div>
      ))}
      {certificates.length === 0 && <p className="text-sm text-muted-foreground">No certificates yet — complete a CPD program to earn one.</p>}
    </section>
  );
}

export default function MyCECertificatesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyCECertificatesPageContent />
    </Suspense>
  );
}
