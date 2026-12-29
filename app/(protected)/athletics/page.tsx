import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { SportsTeamForm } from "@/components/campus/forms";

async function AthleticsDashboardPageContent() {
  await requireRole("ADMIN", "ATHLETICS_COORDINATOR", "REGISTRAR");
  const [teams, upcoming, pendingFacilities, eligibility] = await Promise.all([
    prisma.sportsTeam.findMany({ where: { isActive: true }, orderBy: { sport: "asc" }, include: { _count: { select: { memberships: true } } } }).catch(() => []),
    prisma.sportsEvent.count({ where: { status: "PLANNED", eventDate: { gte: new Date() } } }).catch(() => 0),
    prisma.facilityReservation.count({ where: { status: "PENDING" } }).catch(() => 0),
    prisma.teamMembership.groupBy({ by: ["eligibilityStatus"], where: { leftAt: null }, _count: { _all: true } }).catch(() => []),
  ]);
  const coaches = await prisma.faculty.findMany({ where: { isActive: true }, orderBy: { lastName: "asc" }, take: 100, select: { id: true, firstName: true, lastName: true } }).catch(() => []);
  const eligTotal = eligibility.reduce((s, r) => s + r._count._all, 0);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Athletics</h1>
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{teams.length}</p><p className="text-sm text-muted-foreground">Active teams</p></div>
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{upcoming}</p><p className="text-sm text-muted-foreground">Upcoming events</p></div>
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{pendingFacilities}</p><p className="text-sm text-muted-foreground">Facility requests pending</p></div>
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{eligTotal}</p><p className="text-sm text-muted-foreground">Athletes tracked</p></div>
      </div>
      <SportsTeamForm coaches={coaches.map((c) => ({ id: c.id, label: `${c.lastName}, ${c.firstName}` }))} />
      <div className="space-y-2">
        {teams.map((t) => (
          <div key={t.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <Link className="font-medium underline" href={`/athletics/teams/${t.id}`}>{t.name}</Link>
            <Badge variant="outline">{t.sport} · {t.category}</Badge>
            <span className="text-muted-foreground">{t.academicYear} · {t._count.memberships} members</span>
          </div>
        ))}
        {teams.length === 0 && <p className="text-sm text-muted-foreground">No teams yet.</p>}
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        <Link href="/athletics/events" className="rounded-md border px-3 py-1.5 hover:bg-accent">Events</Link>
        <Link href="/athletics/facilities" className="rounded-md border px-3 py-1.5 hover:bg-accent">Facilities</Link>
        <Link href="/my-athletics" className="rounded-md border px-3 py-1.5 hover:bg-accent">My athletics</Link>
      </div>
    </section>
  );
}

export default function AthleticsDashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AthleticsDashboardPageContent />
    </Suspense>
  );
}
