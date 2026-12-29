import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function HealthContent() {
  await requireRole("HEALTH_OFFICER", "ADMIN");
  // eslint-disable-next-line react-hooks/purity -- server component snapshot of now
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 86400000);
  const [thisWeek, pendingReferrals, dueImmunizations, recent] = await Promise.all([
    prisma.healthConsultation.count({ where: { consultationDate: { gte: weekAgo } } }).catch(() => 0),
    prisma.healthReferral.count({ where: { status: "PENDING" } }).catch(() => 0),
    prisma.immunizationRecord.count({ where: { nextDoseDueAt: { lte: new Date(now.getTime() + 30 * 86400000), gte: now } } }).catch(() => 0),
    prisma.healthConsultation.findMany({
      orderBy: { consultationDate: "desc" }, take: 15,
      include: { student: { select: { studentId: true, lastName: true, firstName: true } } },
    }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Health Services</h1>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{thisWeek}</p><p className="text-sm text-muted-foreground">Consultations this week</p></div>
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{pendingReferrals}</p><p className="text-sm text-muted-foreground">Pending referrals</p></div>
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{dueImmunizations}</p><p className="text-sm text-muted-foreground">Immunization doses due (30d)</p></div>
      </div>
      <div className="space-y-2">
        <h2 className="font-semibold">Recent consultations</h2>
        {recent.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <Link className="underline" href={`/health/students/${c.studentId}`}>{c.student.lastName}, {c.student.firstName} ({c.student.studentId})</Link>
            <Badge variant="outline">{c.consultationType}</Badge>
            <span className="text-muted-foreground">{c.consultationDate.toISOString().slice(0, 10)}</span>
            <Badge variant="secondary">{c.status}</Badge>
          </div>
        ))}
        {recent.length === 0 && <p className="text-sm text-muted-foreground">No consultations yet.</p>}
      </div>
      <p className="text-sm"><Link className="underline" href="/health/consultations/new">New consultation</Link></p>
    </section>
  );
}

export default function HealthDashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <HealthContent />
    </Suspense>
  );
}
