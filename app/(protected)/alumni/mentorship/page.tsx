import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function AlumniMentorshipPageContent() {
  await requireRole("ADMIN", "ALUMNI_RELATIONS_OFFICER", "REGISTRAR");
  const rows = await prisma.alumniMentorship.findMany({
    orderBy: { requestedAt: "desc" }, take: 100,
    include: {
      mentor: { include: { student: { select: { firstName: true, lastName: true } } } },
      mentee: { select: { studentId: true, firstName: true, lastName: true } },
    },
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Mentorship Matches</h1>
      <div className="space-y-2">
        {rows.map((m) => (
          <div key={m.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{m.mentor.student.lastName} → {m.mentee.lastName}, {m.mentee.firstName} ({m.mentee.studentId})</span>
            <Badge variant="outline">{m.focusArea}</Badge>
            <Badge variant={m.status === "COMPLETED" ? "default" : "secondary"}>{m.status}</Badge>
            <span className="text-muted-foreground">{m.meetingCount} meeting(s)</span>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No mentorships yet.</p>}
      </div>
    </section>
  );
}

export default function AlumniMentorshipPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AlumniMentorshipPageContent />
    </Suspense>
  );
}
