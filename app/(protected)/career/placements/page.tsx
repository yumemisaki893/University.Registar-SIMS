import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { PlacementForm, VerifyPlacementButton } from "@/components/campus/forms";

async function CareerPlacementsPageContent() {
  await requireRole("ADMIN", "CAREER_COUNSELOR", "REGISTRAR");
  const [rows, students] = await Promise.all([
    prisma.placementRecord.findMany({
      orderBy: { reportedAt: "desc" }, take: 100,
      include: { student: { select: { studentId: true, lastName: true, firstName: true, program: true, status: true } } },
    }).catch(() => []),
    prisma.student.findMany({ where: { status: "GRADUATED", softDeleted: false }, orderBy: { lastName: "asc" }, take: 200, select: { id: true, studentId: true, firstName: true, lastName: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Placements</h1>
      <PlacementForm students={students.map((s) => ({ id: s.id, label: `${s.lastName}, ${s.firstName} (${s.studentId})` }))} />
      <div className="space-y-2">
        {rows.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{p.student.lastName}, {p.student.firstName} ({p.student.studentId})</span>
            <span className="text-muted-foreground">{p.jobTitle} @ {p.employerName} · {p.employmentType} · from {p.startDate.toISOString().slice(0, 10)}</span>
            <Badge variant={p.verifiedAt ? "default" : "secondary"}>{p.verifiedAt ? "verified" : "unverified"}</Badge>
            {!p.verifiedAt && <span className="ml-auto"><VerifyPlacementButton placementId={p.id} /></span>}
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No placements recorded.</p>}
      </div>
    </section>
  );
}

export default function CareerPlacementsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CareerPlacementsPageContent />
    </Suspense>
  );
}
