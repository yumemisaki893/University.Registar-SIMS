import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { VisitorCheckoutButton, VisitorForm } from "@/components/campus/forms";

async function DormitoryVisitorsPageContent() {
  await requireRole("ADMIN", "DORM_MANAGER", "REGISTRAR");
  const [rows, dorms, students] = await Promise.all([
    prisma.dormitoryVisitor.findMany({
      orderBy: { checkInAt: "desc" }, take: 100,
      include: { studentVisited: { select: { studentId: true, lastName: true, firstName: true } } },
    }).catch(() => []),
    prisma.dormitory.findMany({ select: { id: true, code: true, name: true } }).catch(() => []),
    prisma.student.findMany({ where: { softDeleted: false }, orderBy: { lastName: "asc" }, take: 200, select: { id: true, studentId: true, firstName: true, lastName: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Visitor Log</h1>
      <VisitorForm
        dormitories={dorms.map((d) => ({ id: d.id, label: `${d.code} — ${d.name}` }))}
        students={students.map((s) => ({ id: s.id, label: `${s.lastName}, ${s.firstName} (${s.studentId})` }))}
      />
      <div className="space-y-2">
        {rows.map((v) => (
          <div key={v.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span className="font-medium">{v.visitorName}</span>
            <span className="text-muted-foreground">visiting {v.studentVisited.lastName}, {v.studentVisited.firstName} ({v.studentVisited.studentId}){v.visitorRelation ? ` · ${v.visitorRelation}` : ""}</span>
            <Badge variant={v.checkOutAt ? "secondary" : "default"}>{v.checkOutAt ? "checked out" : "in building"}</Badge>
            <span className="text-xs text-muted-foreground">in {v.checkInAt.toISOString().slice(0, 16).replace("T", " ")}{v.checkOutAt ? ` · out ${v.checkOutAt.toISOString().slice(11, 16)}` : ""}</span>
            {!v.checkOutAt && <span className="ml-auto"><VisitorCheckoutButton visitorId={v.id} /></span>}
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No visitor entries.</p>}
      </div>
    </section>
  );
}

export default function DormitoryVisitorsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <DormitoryVisitorsPageContent />
    </Suspense>
  );
}
