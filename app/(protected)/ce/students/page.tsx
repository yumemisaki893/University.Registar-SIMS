import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { CEStudentRegisterForm, PRCLicenseForm } from "@/components/continuing/forms";

async function CEStudentsPageContent() {
  await requireRole("CE_ADMINISTRATOR", "PRC_LIAISON", "ADMIN");
  const students = await prisma.continuingEducationStudent.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { _count: { select: { enrollments: true, cpdRecords: true, certificates: true } } },
  });
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">CE Students</h1>
      <p className="text-sm text-muted-foreground">Non-degree learners live here (not on Student records). Dual-enrolled degree students link via enrollments.</p>
      <CEStudentRegisterForm />
      <div className="space-y-2">
        {students.map((s) => (
          <div key={s.id} className="space-y-2 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{s.lastName}, {s.firstName}</span>
              <Badge variant="outline">{s.ceStudentNumber}</Badge>
              <Badge variant={s.status === "ACTIVE" ? "default" : "secondary"}>{s.status}</Badge>
              <span className="text-muted-foreground">{s.email} · {s._count.enrollments} enrollments · {s._count.cpdRecords} CPD records · {s._count.certificates} certificates</span>
            </div>
            {s.prcLicenseNumber && <p className="text-muted-foreground">PRC: {s.prcLicenseType ?? "—"} {s.prcLicenseNumber}{s.prcLicenseExpiresAt ? ` (expires ${s.prcLicenseExpiresAt.toISOString().slice(0, 10)})` : ""}</p>}
            <PRCLicenseForm ceStudentId={s.id} />
          </div>
        ))}
        {students.length === 0 && <p className="text-sm text-muted-foreground">No CE students yet.</p>}
      </div>
    </section>
  );
}

export default function CEStudentsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CEStudentsPageContent />
    </Suspense>
  );
}
