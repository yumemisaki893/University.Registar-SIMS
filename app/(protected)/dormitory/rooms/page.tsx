import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { DormitoryForm, RoomForm } from "@/components/campus/forms";

async function DormitoryRoomsPageContent() {
  await requireRole("ADMIN", "DORM_MANAGER", "REGISTRAR");
  const dorms = await prisma.dormitory.findMany({
    orderBy: { code: "asc" },
    include: { rooms: { orderBy: { roomNumber: "asc" } } },
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Dormitories & Rooms</h1>
      <DormitoryForm />
      <RoomForm dormitories={dorms.map((d) => ({ id: d.id, label: `${d.code} — ${d.name}` }))} />
      <div className="space-y-4">
        {dorms.map((d) => (
          <div key={d.id}>
            <h2 className="font-semibold">{d.name} <Badge variant="outline">{d.gender}</Badge> <span className="text-sm font-normal text-muted-foreground">{d.currentOccupancy}/{d.capacity}</span></h2>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {d.rooms.map((r) => (
                <div key={r.id} className="rounded-md border p-3 text-sm">
                  <p className="font-medium">Room {r.roomNumber} <span className="text-muted-foreground">· Floor {r.floor} · {r.roomType}</span></p>
                  <div className="mt-1 flex gap-1" aria-label={`${r.currentOccupancy} of ${r.capacity} occupied`}>
                    {Array.from({ length: r.capacity }).map((_, i) => (
                      <span key={i} className={`h-4 w-5 rounded-sm ${i < r.currentOccupancy ? "bg-primary" : "bg-muted"}`} />
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{r.currentOccupancy}/{r.capacity} occupied{r.hasAircon ? " · aircon" : ""}{r.hasPrivateBath ? " · private bath" : ""}</p>
                </div>
              ))}
            </div>
            {d.rooms.length === 0 && <p className="text-sm text-muted-foreground">No rooms yet.</p>}
          </div>
        ))}
      </div>
    </section>
  );
}

export default function DormitoryRoomsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <DormitoryRoomsPageContent />
    </Suspense>
  );
}
