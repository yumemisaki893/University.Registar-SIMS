import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { AddToTeamForm, EligibilityCertButton, RecheckEligibilityButton } from "@/components/campus/forms";

async function TeamDetailPageContent({ params }: PageProps<"/athletics/teams/[id]">) {
  await requireRole("ADMIN", "ATHLETICS_COORDINATOR", "REGISTRAR");
  const { id } = await params;
  const team = await prisma.sportsTeam.findUnique({
    where: { id },
    include: {
      coach: { select: { firstName: true, lastName: true } },
      memberships: {
        where: { leftAt: null },
        include: { student: { select: { studentId: true, lastName: true, firstName: true } } },
        orderBy: { joinedAt: "asc" },
      },
    },
  });
  if (!team) return <p className="text-sm text-destructive">Team not found.</p>;
  const students = await prisma.student.findMany({
    where: { softDeleted: false, status: "ACTIVE" }, orderBy: { lastName: "asc" }, take: 200,
    select: { id: true, studentId: true, firstName: true, lastName: true },
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{team.name}</h1>
        <Badge variant="outline">{team.sport} · {team.category}</Badge>
        <span className="text-muted-foreground">{team.academicYear}{team.coach ? ` · Coach ${team.coach.lastName}` : ""}</span>
        <span className="ml-auto"><RecheckEligibilityButton teamId={team.id} /></span>
      </div>
      <AddToTeamForm teamId={team.id} students={students.map((s) => ({ id: s.id, label: `${s.lastName}, ${s.firstName} (${s.studentId})` }))} />
      <div className="space-y-2">
        {team.memberships.map((m) => {
          const reasons = (m.eligibilityReasonsJson as { code: string; detail: string }[] | null) ?? [];
          return (
            <div key={m.id} className="space-y-1 rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{m.student.lastName}, {m.student.firstName} ({m.student.studentId})</span>
                <Badge variant={m.eligibilityStatus === "ELIGIBLE" ? "default" : m.eligibilityStatus === "INELIGIBLE" ? "destructive" : "secondary"}>{m.eligibilityStatus}</Badge>
                {m.position && <span className="text-muted-foreground">{m.position}{m.jerseyNumber ? ` · #${m.jerseyNumber}` : ""}</span>}
                <span className="ml-auto"><EligibilityCertButton studentId={m.studentId} /></span>
              </div>
              {reasons.length > 0 && <p className="text-xs text-destructive">{reasons.map((r) => `${r.code}: ${r.detail}`).join(" · ")}</p>}
              {m.eligibilityCheckedAt && <p className="text-xs text-muted-foreground">Checked {m.eligibilityCheckedAt.toISOString().slice(0, 16).replace("T", " ")}</p>}
            </div>
          );
        })}
        {team.memberships.length === 0 && <p className="text-sm text-muted-foreground">No roster members yet.</p>}
      </div>
    </section>
  );
}

export default function TeamDetailPage(props: Parameters<typeof TeamDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <TeamDetailPageContent {...props} />
    </Suspense>
  );
}
