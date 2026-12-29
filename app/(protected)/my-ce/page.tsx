import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { EnrollOfferingButton } from "@/components/continuing/forms";
import { resolveMyCEStudent } from "@/lib/continuing/students";

async function MyCEDashboardPageContent() {
  const actor = await requireRole("STUDENT", "CE_ADMINISTRATOR", "PRC_LIAISON", "ADMIN");
  const ce = await resolveMyCEStudent().catch(() => null);
  if (!ce) {
    return (
      <section className="space-y-3">
        <h1 className="text-2xl font-semibold">My CE / CPD</h1>
        <p className="text-sm text-muted-foreground">No CE student record is linked to your account yet. If you are a degree student, enroll in a CPE offering below (your CE record is created by the CE office) or contact the continuing education unit.</p>
      </section>
    );
  }
  const [enrollments, cpdAgg, certificates, upcoming] = await Promise.all([
    prisma.cPEEnrollment.count({ where: { ceStudentId: ce.id, status: { in: ["ENROLLED", "IN_PROGRESS"] } } }).catch(() => 0),
    prisma.cPDRecord.aggregate({ where: { ceStudentId: ce.id, verified: true }, _sum: { units: true } }).catch(() => null),
    prisma.cPDCertificate.count({ where: { ceStudentId: ce.id, revokedAt: null } }).catch(() => 0),
    prisma.cPEOffering.findMany({
      where: { status: "OPEN" },
      include: { program: { select: { title: true, code: true, cpdUnits: true, prcProfession: true, fee: true } } },
      take: 20,
    }).catch(() => []),
  ]);
  void actor;
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">My CE / CPD</h1>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-md border p-4"><p className="text-sm text-muted-foreground">Verified CPD units</p><p className="text-3xl font-semibold">{Number(cpdAgg?._sum?.units ?? 0)}</p></div>
        <div className="rounded-md border p-4"><p className="text-sm text-muted-foreground">Active enrollments</p><p className="text-3xl font-semibold">{enrollments}</p></div>
        <div className="rounded-md border p-4"><p className="text-sm text-muted-foreground">Certificates</p><p className="text-3xl font-semibold">{certificates}</p></div>
      </div>
      <nav className="flex flex-wrap gap-3 text-sm underline">
        <Link href="/my-ce/enrollments">Enrollments</Link>
        <Link href="/my-ce/cpd">CPD log</Link>
        <Link href="/my-ce/certificates">Certificates</Link>
        <Link href="/my-ce/licensure">Licensure</Link>
        <Link href="/my-ce/profile">Profile</Link>
      </nav>
      <h2 className="text-lg font-semibold">Open offerings</h2>
      <div className="space-y-2">
        {upcoming.map((o) => (
          <div key={o.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{o.program.title}</span>
            <Badge variant="outline">{o.offeringCode}</Badge>
            <span className="text-muted-foreground">{Number(o.program.cpdUnits)} CPD units · {o.enrolledCount}/{o.capacity}{o.program.prcProfession ? ` · ${o.program.prcProfession}` : ""}</span>
            <EnrollOfferingButton offeringId={o.id} ceStudentId={ce.id} free={o.freeOffering} fee={Number(o.program.fee)} />
          </div>
        ))}
        {upcoming.length === 0 && <p className="text-sm text-muted-foreground">No open offerings.</p>}
      </div>
    </section>
  );
}

export default function MyCEDashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyCEDashboardPageContent />
    </Suspense>
  );
}
