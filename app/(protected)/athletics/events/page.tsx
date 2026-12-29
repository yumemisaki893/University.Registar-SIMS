import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { SportsEventForm } from "@/components/campus/forms";

async function SportsEventsPageContent() {
  await requireRole("ADMIN", "ATHLETICS_COORDINATOR", "REGISTRAR");
  const rows = await prisma.sportsEvent.findMany({ orderBy: { eventDate: "asc" }, take: 100 }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Sports Events</h1>
      <SportsEventForm />
      <div className="space-y-2">
        {rows.map((e) => (
          <div key={e.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{e.name}</span>
            <Badge variant="outline">{e.eventType} · {e.sport}</Badge>
            <Badge variant={e.status === "COMPLETED" ? "default" : "secondary"}>{e.status}</Badge>
            <span className="text-muted-foreground">{e.eventDate.toISOString().slice(0, 10)}{e.venue ? ` · ${e.venue}` : ""}</span>
            {e.resultSummary && <span className="w-full text-xs">{e.resultSummary}</span>}
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No events.</p>}
      </div>
    </section>
  );
}

export default function SportsEventsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <SportsEventsPageContent />
    </Suspense>
  );
}
