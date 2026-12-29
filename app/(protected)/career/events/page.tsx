import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { CareerEventForm, MarkAttendanceButton, RegisterEventButton } from "@/components/campus/forms";

async function CareerEventsPageContent({ searchParams }: PageProps<"/career/events">) {
  const user = await requireRole("ADMIN", "CAREER_COUNSELOR", "REGISTRAR", "STUDENT");
  const sp = await searchParams;
  const eventId = typeof sp?.event === "string" ? sp.event : undefined;
  const rows = await prisma.careerEvent.findMany({
    orderBy: { eventDate: "asc" }, take: 50,
    include: { registrations: { select: { studentId: true, attended: true } } },
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Career Events</h1>
      {(user.role === "ADMIN" || user.role === "CAREER_COUNSELOR") && <CareerEventForm />}
      <div className="space-y-2">
        {rows.map((e) => (
          <div key={e.id} className="space-y-1 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{e.title}</span>
              <Badge variant="outline">{e.eventType}</Badge>
              <Badge>{e.status}</Badge>
              <span className="text-muted-foreground">{e.eventDate.toISOString().slice(0, 10)}{e.venue ? ` · ${e.venue}` : ""}{e.isOnline ? " · online" : ""} · {e.registeredCount}{e.capacity ? `/${e.capacity}` : ""} registered</span>
              <span className="ml-auto inline-flex gap-1">
                {user.role === "STUDENT" && <RegisterEventButton eventId={e.id} />}
                {(user.role === "ADMIN" || user.role === "CAREER_COUNSELOR") && (
                  <>
                    <a className="underline" href={`/career/events?event=${e.id}`}>Registrations</a>
                    <MarkAttendanceButton eventId={e.id} studentIds={e.registrations.map((r) => r.studentId)} />
                  </>
                )}
              </span>
            </div>
            {eventId === e.id && (
              <ul className="text-xs text-muted-foreground">
                {e.registrations.map((r) => <li key={r.studentId}>{r.studentId} — {r.attended ? "attended" : "registered"}</li>)}
                {e.registrations.length === 0 && <li>No registrations.</li>}
              </ul>
            )}
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No events.</p>}
      </div>
    </section>
  );
}

export default function CareerEventsPage(props: Parameters<typeof CareerEventsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CareerEventsPageContent {...props} />
    </Suspense>
  );
}
