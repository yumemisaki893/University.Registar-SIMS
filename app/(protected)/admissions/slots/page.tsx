import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { SlotForm, SlotQuotaEditor } from "@/components/admissions/officer-forms";

async function AdmissionsSlotsPageContent({ searchParams }: PageProps<"/admissions/slots">) {
  await requireRole("ADMIN", "ADMISSIONS_OFFICER");
  const sp = await searchParams;
  const cycleId = typeof sp?.cycleId === "string" ? sp.cycleId : undefined;
  const [cycles, slots] = await Promise.all([
    prisma.applicationCycle.findMany({ orderBy: { opensAt: "desc" }, select: { id: true, code: true } }),
    prisma.programSlot.findMany({
      where: { ...(cycleId ? { cycleId } : {}) },
      orderBy: [{ cycle: { opensAt: "desc" } }, { program: "asc" }],
      include: { cycle: { select: { code: true } } },
    }),
  ]);
  const usage = new Map<string, number>();
  if (slots.length) {
    const grouped = await prisma.application.groupBy({
      by: ["cycleId", "program", "yearLevel"],
      where: { offer: { isNot: { revokedAt: null } } },
      _count: { _all: true },
    });
    for (const g of grouped) usage.set(`${g.cycleId}|${g.program}|${g.yearLevel}`, g._count._all);
  }
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Program Slots & Quotas</h1>
      <SlotForm cycles={cycles} />
      <form method="get" className="flex items-end gap-2">
        <label className="block space-y-1 text-sm">Cycle
          <select name="cycleId" defaultValue={cycleId ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="">All cycles</option>
            {cycles.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
          </select>
        </label>
        <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Filter</button>
      </form>
      <div className="space-y-2">
        {slots.map((s) => {
          const used = usage.get(`${s.cycleId}|${s.program}|${s.yearLevel}`) ?? 0;
          const pct = Math.min(100, Math.round((used / Math.max(1, s.quota)) * 100));
          const reserved = (s.reservedSlotsJson as Record<string, number> | null) ?? {};
          return (
            <div key={s.id} className="rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{s.program}</span>
                <Badge variant="outline">{s.cycle.code} · Year {s.yearLevel}</Badge>
                {!s.isActive && <Badge variant="destructive">inactive</Badge>}
                <span className="text-muted-foreground">Quota {s.quota} · used {used} · waitlist ≤ {s.waitlistEnabled ? s.waitlistMax : "disabled"}</span>
                <span className="ml-auto"><SlotQuotaEditor slotId={s.id} /></span>
              </div>
              <div className="mt-2 h-2.5 rounded bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Quota usage ${s.program}`}>
                <div className="h-full rounded bg-primary" style={{ width: `${pct}%` }} />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">Reserved: {Object.entries(reserved).map(([k, v]) => `${k} ${v}`).join(", ") || "none"}</p>
            </div>
          );
        })}
        {slots.length === 0 && <p className="text-sm text-muted-foreground">No program slots yet.</p>}
      </div>
    </section>
  );
}

export default function AdmissionsSlotsPage(props: Parameters<typeof AdmissionsSlotsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AdmissionsSlotsPageContent {...props} />
    </Suspense>
  );
}
