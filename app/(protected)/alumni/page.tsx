import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { recomputeAllEngagementScores } from "@/lib/alumni/actions";

async function AlumniDashboardPageContent() {
  const user = await requireRole("ADMIN", "ALUMNI_RELATIONS_OFFICER", "REGISTRAR");
  const [total, engaged, givingYtd, upcoming] = await Promise.all([
    prisma.alumniRecord.count().catch(() => 0),
    prisma.alumniRecord.count({ where: { engagementScore: { gte: 50 } } }).catch(() => 0),
    prisma.donation.aggregate({ where: { paymentDate: { gte: new Date(new Date().getFullYear(), 0, 1) } }, _sum: { amount: true } }).catch(() => null),
    prisma.alumniEvent.count({ where: { status: "PLANNED", eventDate: { gte: new Date() } } }).catch(() => 0),
  ]);
  const recent = await prisma.alumniRecord.findMany({
    orderBy: { engagementScore: "desc" }, take: 10,
    include: { student: { select: { studentId: true, firstName: true, lastName: true } } },
  }).catch(() => []);
  async function recomputeAction() {
    "use server";
    await recomputeAllEngagementScores(user.id).catch(() => undefined);
  }
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Alumni Relations</h1>
        <form action={recomputeAction} className="ml-auto">
          <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Recompute engagement scores</button>
        </form>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{total}</p><p className="text-sm text-muted-foreground">Total alumni</p></div>
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{engaged}</p><p className="text-sm text-muted-foreground">Engaged (score ≥ 50)</p></div>
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">₱{Number(givingYtd?._sum.amount ?? 0).toLocaleString()}</p><p className="text-sm text-muted-foreground">Giving YTD</p></div>
        <div className="rounded-md border p-3"><p className="text-2xl font-semibold">{upcoming}</p><p className="text-sm text-muted-foreground">Upcoming events</p></div>
      </div>
      <div className="space-y-1">
        <h2 className="font-semibold">Most engaged alumni</h2>
        {recent.map((a) => (
          <div key={a.id} className="flex items-center gap-2 rounded-md border p-2 text-sm">
            <Link className="underline" href={`/alumni/${a.student.studentId}`}>{a.student.lastName}, {a.student.firstName}</Link>
            <Badge variant="outline">{a.alumniNumber ?? "no number"}</Badge>
            <span className="ml-auto text-muted-foreground">score {Math.round(a.engagementScore)}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        {[["/alumni/events", "Events"], ["/alumni/campaigns", "Giving campaigns"], ["/alumni/mentorship", "Mentorship"], ["/alumni/chapters", "Chapters"], ["/my-alumni", "My alumni profile"]].map(([href, label]) => (
          <Link key={href} href={href} className="rounded-md border px-3 py-1.5 hover:bg-accent">{label}</Link>
        ))}
      </div>
    </section>
  );
}

export default function AlumniDashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AlumniDashboardPageContent />
    </Suspense>
  );
}
