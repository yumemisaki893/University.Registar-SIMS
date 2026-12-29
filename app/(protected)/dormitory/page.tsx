import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function DormitoryDashboardPageContent() {
  await requireRole("ADMIN", "DORM_MANAGER", "REGISTRAR");
  const [dorms, checkinsToday, overdueBillings, openIncidents] = await Promise.all([
    prisma.dormitory.findMany({ include: { _count: { select: { rooms: true } } } }).catch(() => []),
    prisma.dormitoryAssignment.count({ where: { checkInAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) } } }).catch(() => 0),
    prisma.dormitoryBilling.count({ where: { status: { in: ["PENDING", "OVERDUE"] }, dueDate: { lt: new Date() } } }).catch(() => 0),
    prisma.dormitoryIncident.count({ where: { resolutionStatus: { in: ["OPEN", "UNDER_REVIEW"] } } }).catch(() => 0),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Dormitory Management</h1>
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{checkinsToday}</p><p className="text-sm text-muted-foreground">Check-ins today</p></div>
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{overdueBillings}</p><p className="text-sm text-muted-foreground">Overdue billings</p></div>
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{openIncidents}</p><p className="text-sm text-muted-foreground">Open incidents</p></div>
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{dorms.reduce((s, d) => s + d.currentOccupancy, 0)}</p><p className="text-sm text-muted-foreground">Current occupants</p></div>
      </div>
      <div className="space-y-2">
        {dorms.map((d) => (
          <div key={d.id} className="rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{d.name}</span>
              <Badge variant="outline">{d.gender}</Badge>
              <span className="text-muted-foreground">{d.currentOccupancy}/{d.capacity} occupants · {d._count.rooms} rooms · ₱{d.monthlyRate.toFixed(2)}/mo</span>
            </div>
            <div className="mt-2 h-2.5 rounded bg-muted" role="progressbar" aria-valuenow={d.capacity ? Math.round((d.currentOccupancy / d.capacity) * 100) : 0} aria-valuemin={0} aria-valuemax={100} aria-label={`Occupancy ${d.name}`}>
              <div className="h-full rounded bg-primary" style={{ width: `${d.capacity ? Math.min(100, Math.round((d.currentOccupancy / d.capacity) * 100)) : 0}%` }} />
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        {[["/dormitory/rooms", "Rooms"], ["/dormitory/assignments", "Assignments"], ["/dormitory/billings", "Billings"], ["/dormitory/incidents", "Incidents"], ["/dormitory/visitors", "Visitors"]].map(([href, label]) => (
          <Link key={href} href={href} className="rounded-md border px-3 py-1.5 hover:bg-accent">{label}</Link>
        ))}
      </div>
    </section>
  );
}

export default function DormitoryDashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <DormitoryDashboardPageContent />
    </Suspense>
  );
}
