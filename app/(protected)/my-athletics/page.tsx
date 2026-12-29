import { Suspense } from "react";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function MyAthleticsPageContent() {
  const actor = await requireUser();
  const me = actor.role === "STUDENT"
    ? await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } })
    : null;
  const studentId = me?.linkedStudentId ?? null;
  if (!studentId) return <p className="text-sm text-muted-foreground">No linked student record.</p>;
  const [memberships, events] = await Promise.all([
    prisma.teamMembership.findMany({
      where: { studentId, leftAt: null },
      include: { team: { select: { name: true, sport: true, academicYear: true } } },
    }).catch(() => []),
    prisma.sportsEvent.findMany({ where: { status: "PLANNED", eventDate: { gte: new Date() } }, orderBy: { eventDate: "asc" }, take: 20 }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">My Athletics</h1>
      {memberships.map((m) => {
        const reasons = (m.eligibilityReasonsJson as { code: string; detail: string }[] | null) ?? [];
        return (
          <div key={m.id} className="rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{m.team.name}</span>
              <Badge variant="outline">{m.team.sport}</Badge>
              <Badge variant={m.eligibilityStatus === "ELIGIBLE" ? "default" : m.eligibilityStatus === "INELIGIBLE" ? "destructive" : "secondary"}>{m.eligibilityStatus}</Badge>
              {m.position && <span className="text-muted-foreground">{m.position}{m.jerseyNumber ? ` · #${m.jerseyNumber}` : ""}</span>}
            </div>
            {reasons.length > 0 && <p className="mt-1 text-xs text-destructive">{reasons.map((r) => r.detail).join(" · ")}</p>}
          </div>
        );
      })}
      {memberships.length === 0 && <p className="text-sm text-muted-foreground">You are not on any team roster.</p>}
      {events.length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Upcoming events</p>
          {events.map((e) => <p key={e.id}>{e.name} — {e.eventDate.toISOString().slice(0, 10)}{e.venue ? ` · ${e.venue}` : ""}</p>)}
        </div>
      )}
    </section>
  );
}

export default function MyAthleticsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyAthleticsPageContent />
    </Suspense>
  );
}
