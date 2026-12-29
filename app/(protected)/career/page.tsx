import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function CareerDashboardPageContent() {
  await requireRole("ADMIN", "CAREER_COUNSELOR", "REGISTRAR");
  const [activePostings, pendingApps, upcomingEvents, graduates, placementsRecent] = await Promise.all([
    prisma.jobPosting.count({ where: { status: "ACTIVE" } }).catch(() => 0),
    prisma.jobApplication.count({ where: { status: "SUBMITTED" } }).catch(() => 0),
    // eslint-disable-next-line react-hooks/purity -- server component snapshot of now
    prisma.careerEvent.count({ where: { status: "PLANNED", eventDate: { gte: new Date() } } }).catch(() => 0),
    prisma.student.count({ where: { status: "GRADUATED", softDeleted: false } }).catch(() => 0),
    // eslint-disable-next-line react-hooks/purity -- server component snapshot of now
    prisma.placementRecord.count({ where: { reportedAt: { gte: new Date(Date.now() - 180 * 86400000) } } }).catch(() => 0),
  ]);
  const placedGraduates = await prisma.placementRecord.groupBy({
    by: ["studentId"],
    where: { student: { status: "GRADUATED" } },
    _count: { _all: true },
  }).catch(() => []);
  const rate = graduates ? Math.round((placedGraduates.length / graduates) * 100) : 0;
  const cards: [string, string, string][] = [
    ["Active postings", String(activePostings), "/career/job-postings"],
    ["Applications pending review", String(pendingApps), "/career/applications"],
    ["Upcoming events", String(upcomingEvents), "/career/events"],
    ["Graduate placement rate", `${rate}% (${placedGraduates.length}/${graduates})`, "/career/placements"],
  ];
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Career Services</h1>
      <div className="grid gap-3 sm:grid-cols-4">
        {cards.map(([label, value, href]) => (
          <Link key={label} href={href} className="rounded-md border p-3 hover:bg-accent">
            <p className="text-2xl font-semibold">{value}</p>
            <p className="text-sm text-muted-foreground">{label}</p>
          </Link>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Placements recorded in last 6 months: {placementsRecent}. <Badge variant="outline">employer portal deferred — counselors proxy reviews</Badge></p>
      <div className="flex flex-wrap gap-2 text-sm">
        {[["/career/employers", "Employers"], ["/career/job-postings", "Job postings"], ["/career/applications", "Applications"], ["/career/events", "Events"], ["/career/placements", "Placements"]].map(([href, label]) => (
          <Link key={href} href={href} className="rounded-md border px-3 py-1.5 hover:bg-accent">{label}</Link>
        ))}
      </div>
    </section>
  );
}

export default function CareerDashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CareerDashboardPageContent />
    </Suspense>
  );
}
