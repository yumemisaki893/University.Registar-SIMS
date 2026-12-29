import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { FacilityDecisionButtons, FacilityReservationForm } from "@/components/campus/forms";

async function FacilitiesPageContent() {
  await requireRole("ADMIN", "ATHLETICS_COORDINATOR", "REGISTRAR", "FACULTY");
  const rows = await prisma.facilityReservation.findMany({ orderBy: { startDateTime: "asc" }, take: 100 }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Facility Reservations</h1>
      <FacilityReservationForm />
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{r.facilityName}</span>
            <span className="text-muted-foreground">{r.startDateTime.toISOString().slice(0, 16).replace("T", " ")} → {r.endDateTime.toISOString().slice(11, 16)} · {r.purpose}</span>
            <Badge variant={r.status === "APPROVED" ? "default" : r.status === "REJECTED" || r.status === "CANCELLED" ? "destructive" : "secondary"}>{r.status}</Badge>
            {r.status === "PENDING" && <span className="ml-auto"><FacilityDecisionButtons reservationId={r.id} /></span>}
            {r.rejectionReason && <span className="w-full text-xs text-muted-foreground">{r.rejectionReason}</span>}
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No reservations.</p>}
      </div>
    </section>
  );
}

export default function FacilitiesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <FacilitiesPageContent />
    </Suspense>
  );
}
