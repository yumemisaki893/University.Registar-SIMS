import { Suspense } from "react";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ApplyJobForm, RegisterEventButton } from "@/components/campus/forms";

async function MyCareerPageContent() {
  const actor = await requireUser();
  const me = actor.role === "STUDENT"
    ? await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } })
    : null;
  const studentId = me?.linkedStudentId ?? null;
  if (!studentId) return <p className="text-sm text-muted-foreground">No linked student record.</p>;
  const student = await prisma.student.findUniqueOrThrow({ where: { id: studentId }, select: { program: true, yearLevel: true } });
  const [jobs, myApps, events, placements] = await Promise.all([
    prisma.jobPosting.findMany({
      where: { status: "ACTIVE" }, orderBy: { postedAt: "desc" }, take: 50,
      include: { employer: { select: { name: true } } },
    }).catch(() => []),
    prisma.jobApplication.findMany({ where: { studentId }, include: { jobPosting: { select: { title: true } } } }).catch(() => []),
    prisma.careerEvent.findMany({ where: { status: "PLANNED", eventDate: { gte: new Date() } }, orderBy: { eventDate: "asc" }, take: 20 }).catch(() => []),
    prisma.placementRecord.findMany({ where: { studentId }, orderBy: { reportedAt: "desc" } }).catch(() => []),
  ]);
  const appliedIds = new Set(myApps.map((a) => a.jobPostingId));
  const eligible = (j: (typeof jobs)[number]) => {
    const progs = (j.targetProgramsJson as string[] | null) ?? [];
    const years = (j.targetYearLevelsJson as number[] | null) ?? [];
    return (!progs.length || progs.includes(student.program)) && (!years.length || years.includes(student.yearLevel));
  };
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">My Career</h1>
      <div className="space-y-2">
        <h2 className="font-semibold">Job board (filtered for {student.program} Y{student.yearLevel})</h2>
        {jobs.map((j) => (
          <div key={j.id} className="space-y-1 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{j.title}</span>
              <span className="text-muted-foreground">{j.employer.name} · {j.employmentType}{j.location ? ` · ${j.location}` : ""}</span>
              {!eligible(j) && <Badge variant="outline">not eligible</Badge>}
              {appliedIds.has(j.id) && <Badge>applied</Badge>}
            </div>
            <p className="text-muted-foreground">{j.description.slice(0, 200)}</p>
            {eligible(j) && !appliedIds.has(j.id) && <ApplyJobForm jobPostingId={j.id} />}
          </div>
        ))}
        {jobs.length === 0 && <p className="text-sm text-muted-foreground">No active postings.</p>}
      </div>
      {myApps.length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">My applications</p>
          {myApps.map((a) => <p key={a.id} className="border-b py-1 last:border-0">{a.jobPosting.title} — <Badge variant="outline">{a.status}</Badge>{a.feedback ? ` · ${a.feedback}` : ""}</p>)}
        </div>
      )}
      {events.length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Upcoming events</p>
          {events.map((e) => (
            <div key={e.id} className="flex items-center gap-2 border-b py-1 last:border-0">
              <span>{e.title} ({e.eventDate.toISOString().slice(0, 10)})</span>
              <span className="ml-auto"><RegisterEventButton eventId={e.id} /></span>
            </div>
          ))}
        </div>
      )}
      {placements.length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">My placements</p>
          {placements.map((p) => <p key={p.id}>{p.jobTitle} @ {p.employerName} — from {p.startDate.toISOString().slice(0, 10)}</p>)}
        </div>
      )}
    </section>
  );
}

export default function MyCareerPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyCareerPageContent />
    </Suspense>
  );
}
