import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function GradDashboardPageContent() {
  await requireRole("ADMIN", "GRADUATE_STUDIES_DIRECTOR", "THESIS_ADVISOR", "REGISTRAR");
  const [enrolled, proposalsPending, defensesWeek, expectedGrads] = await Promise.all([
    prisma.graduateStudent.count().catch(() => 0),
    prisma.thesisProposal.count({ where: { status: { in: ["SUBMITTED", "UNDER_REVIEW"] } } }).catch(() => 0),
    // eslint-disable-next-line react-hooks/purity -- server component snapshot of now
    prisma.defenseSchedule.count({ where: { scheduledAt: { gte: new Date(), lte: new Date(Date.now() + 7 * 86400000) }, status: "SCHEDULED" } }).catch(() => 0),
    prisma.graduateStudent.count({ where: { thesisStage: "COMPLETED" } }).catch(() => 0),
  ]);
  const upcoming = await prisma.defenseSchedule.findMany({
    where: { status: "SCHEDULED", scheduledAt: { gte: new Date() } },
    orderBy: { scheduledAt: "asc" }, take: 10,
    include: { graduateStudent: { include: { student: { select: { lastName: true, firstName: true } } } } },
  }).catch(() => []);
  const cards: [string, string][] = [
    ["Enrolled graduate students", String(enrolled)],
    ["Proposals pending review", String(proposalsPending)],
    ["Defenses this week", String(defensesWeek)],
    ["Thesis-completed students", String(expectedGrads)],
  ];
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Graduate Studies</h1>
      <div className="grid gap-3 sm:grid-cols-4">
        {cards.map(([label, value]) => (
          <div key={label} className="rounded-md border p-3"><p className="text-2xl font-semibold">{value}</p><p className="text-sm text-muted-foreground">{label}</p></div>
        ))}
      </div>
      <div className="space-y-2">
        <h2 className="font-semibold">Upcoming defenses</h2>
        {upcoming.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span className="font-medium">{d.graduateStudent.student.lastName}, {d.graduateStudent.student.firstName}</span>
            <Badge variant="outline">{d.defenseType}</Badge>
            <span className="text-muted-foreground">{d.scheduledAt.toISOString().slice(0, 16).replace("T", " ")} · {d.mode}</span>
          </div>
        ))}
        {upcoming.length === 0 && <p className="text-sm text-muted-foreground">No upcoming defenses.</p>}
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        {[["/grad-studies/programs", "Programs"], ["/grad-studies/students", "Students"], ["/grad-studies/defenses", "Defense calendar"], ["/my-graduate-studies", "My studies"], ["/faculty/grad-advising", "Adviser view"]].map(([href, label]) => (
          <Link key={href} href={href} className="rounded-md border px-3 py-1.5 hover:bg-accent">{label}</Link>
        ))}
      </div>
    </section>
  );
}

export default function GradDashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <GradDashboardPageContent />
    </Suspense>
  );
}
