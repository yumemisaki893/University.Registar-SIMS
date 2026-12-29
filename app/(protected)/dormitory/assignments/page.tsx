import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { AssignRoomForm, DormCheckActions } from "@/components/campus/forms";

async function DormitoryAssignmentsPageContent() {
  await requireRole("ADMIN", "DORM_MANAGER", "REGISTRAR");
  const [assignments, rooms, students] = await Promise.all([
    prisma.dormitoryAssignment.findMany({
      orderBy: { assignedAt: "desc" }, take: 100,
      include: {
        room: { include: { dormitory: { select: { code: true, name: true } } } },
        student: { select: { studentId: true, lastName: true, firstName: true } },
      },
    }).catch(() => []),
    prisma.dormitoryRoom.findMany({
      where: { isActive: true },
      include: { dormitory: { select: { code: true, gender: true } } },
      take: 200,
    }).catch(() => []),
    prisma.student.findMany({ where: { softDeleted: false, status: "ACTIVE" }, orderBy: { lastName: "asc" }, take: 200, select: { id: true, studentId: true, firstName: true, lastName: true, gender: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Room Assignments</h1>
      <AssignRoomForm
        rooms={rooms.map((r) => ({ id: r.id, label: `${r.dormitory.code} · Room ${r.roomNumber} (${r.currentOccupancy}/${r.capacity})` }))}
        students={students.map((s) => ({ id: s.id, label: `${s.lastName}, ${s.firstName} (${s.studentId})` }))}
      />
      <div className="space-y-2">
        {assignments.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{a.student.lastName}, {a.student.firstName} ({a.student.studentId})</span>
            <span className="text-muted-foreground">{a.room.dormitory.name} · Room {a.room.roomNumber}{a.bedNumber ? ` · Bed ${a.bedNumber}` : ""}</span>
            <Badge variant={a.status === "CHECKED_IN" ? "default" : a.status === "CHECKED_OUT" ? "secondary" : "outline"}>{a.status}</Badge>
            <span className="text-xs text-muted-foreground">{a.academicYear} {a.semester} · ₱{a.monthlyRate.toFixed(2)}/mo{a.securityDepositPaid ? " · deposit paid" : ""}</span>
            <span className="ml-auto"><DormCheckActions assignmentId={a.id} status={a.status} /></span>
          </div>
        ))}
        {assignments.length === 0 && <p className="text-sm text-muted-foreground">No assignments.</p>}
      </div>
    </section>
  );
}

export default function DormitoryAssignmentsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <DormitoryAssignmentsPageContent />
    </Suspense>
  );
}
