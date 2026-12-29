import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { AlumniEventForm } from "@/components/phase13/forms";

async function AlumniEventsPageContent() {
  await requireRole("ADMIN", "ALUMNI_RELATIONS_OFFICER", "REGISTRAR");
  const rows = await prisma.alumniEvent.findMany({ orderBy: { eventDate: "desc" }, take: 50, include: { _count: { select: { registrations: true } } } }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Alumni Events</h1>
      <AlumniEventForm />
      <div className="space-y-2">
        {rows.map((e) => (
          <div key={e.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{e.title}</span>
            <Badge variant="outline">{e.eventType}</Badge>
            <Badge>{e.status}</Badge>
            <span className="text-muted-foreground">{e.eventDate.toISOString().slice(0, 10)}{e.venue ? ` · ${e.venue}` : ""} · {e.registeredCount}{e.capacity ? `/${e.capacity}` : ""} registered</span>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No events.</p>}
      </div>
    </section>
  );
}

export default function AlumniEventsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AlumniEventsPageContent />
    </Suspense>
  );
}
