import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ExternalCPDSubmitForm, PRCReportButton } from "@/components/continuing/forms";
import { resolveMyCEStudent } from "@/lib/continuing/students";

async function MyCECPDPageContent() {
  await requireRole("STUDENT", "CE_ADMINISTRATOR", "PRC_LIAISON", "ADMIN");
  const ce = await resolveMyCEStudent().catch(() => null);
  if (!ce) return <p className="text-sm text-muted-foreground">No CE student record linked to your account.</p>;
  const [ceRow, records, providers, programs] = await Promise.all([
    prisma.continuingEducationStudent.findUnique({ where: { id: ce.id }, select: { prcLicenseType: true } }).catch(() => null),
    prisma.cPDRecord.findMany({ where: { ceStudentId: ce.id }, orderBy: { activityDate: "desc" }, take: 100 }),
    prisma.externalCPDProvider.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, isVerified: true } }).catch(() => []),
    prisma.continuingEducationProgram.findMany({ where: { isActive: true }, take: 100, select: { id: true, code: true, title: true, prcProfession: true } }).catch(() => []),
  ]);
  const verifiedTotal = records.filter((r) => r.verified).reduce((a, r) => a + Number(r.units), 0);
  const profession = ceRow?.prcLicenseType ?? "NURSING";
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">My CPD Record</h1>
      <p className="text-sm text-muted-foreground">Verified units: <strong>{verifiedTotal}</strong>. Unverified records do <strong>not</strong> count toward PRC renewal totals until the PRC liaison verifies them.</p>
      <PRCReportButton ceStudentId={ce.id} prcProfession={profession} />
      <ExternalCPDSubmitForm ceStudentId={ce.id} providers={providers} programs={programs} />
      <div className="space-y-2">
        {records.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{r.title}</span>
            <Badge variant={r.verified ? "default" : "secondary"}>{r.verified ? "VERIFIED" : "PENDING VERIFICATION"}</Badge>
            <span className="text-muted-foreground">{r.activityDate.toISOString().slice(0, 10)} · {Number(r.units)} units · {r.source.replace(/_/g, " ")}{r.certificateNumber ? ` · Cert ${r.certificateNumber}` : ""}</span>
          </div>
        ))}
        {records.length === 0 && <p className="text-sm text-muted-foreground">No CPD records yet.</p>}
      </div>
    </section>
  );
}

export default function MyCECPDPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyCECPDPageContent />
    </Suspense>
  );
}
