import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function DefensesCalendarPageContent() {
  await requireRole("ADMIN", "GRADUATE_STUDIES_DIRECTOR", "THESIS_ADVISOR", "REGISTRAR");
  const rows = await prisma.defenseSchedule.findMany({
    orderBy: { scheduledAt: "asc" }, take: 100,
    include: { graduateStudent: { include: { student: { select: { lastName: true, firstName: true } } } } },
  }).catch(() => []);
  const byDay = new Map<string, typeof rows>();
  for (const r of rows) {
    const day = r.scheduledAt.toISOString().slice(0, 10);
    byDay.set(day, [...(byDay.get(day) ?? []), r]);
  }
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Defense Calendar</h1>
      {[...byDay.entries()].map(([day, items]) => (
        <div key={day}>
          <h2 className="font-semibold">{day}</h2>
          <div className="mt-1 space-y-1">
            {items.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
                <span className="font-medium">{d.scheduledAt.toISOString().slice(11, 16)}</span>
                <Badge variant="outline">{d.defenseType}</Badge>
                <span>{d.graduateStudent.student.lastName}, {d.graduateStudent.student.firstName}</span>
                <span className="text-muted-foreground">{d.titleAtTime} · {d.mode}</span>
                <Badge variant={d.status === "COMPLETED" ? "default" : "secondary"}>{d.status}{d.outcome ? ` · ${d.outcome}` : ""}</Badge>
              </div>
            ))}
          </div>
        </div>
      ))}
      {rows.length === 0 && <p className="text-sm text-muted-foreground">No defenses scheduled.</p>}
    </section>
  );
}

export default function DefensesCalendarPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <DefensesCalendarPageContent />
    </Suspense>
  );
}
