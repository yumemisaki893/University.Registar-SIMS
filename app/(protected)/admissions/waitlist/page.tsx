import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { WaitlistActions } from "@/components/admissions/officer-forms";
import { promoteFromWaitlist } from "@/lib/admissions/promotions";

async function AdmissionsWaitlistPageContent({ searchParams }: PageProps<"/admissions/waitlist">) {
  await requireRole("ADMIN", "ADMISSIONS_OFFICER", "ADMISSIONS_EVALUATOR");
  const sp = await searchParams;
  const cycleId = typeof sp?.cycleId === "string" ? sp.cycleId : undefined;
  const program = typeof sp?.program === "string" ? sp.program : undefined;
  const rows = await prisma.waitlistEntry.findMany({
    where: {
      removedAt: null, promotedAt: null,
      ...(cycleId ? { cycleId } : {}),
      ...(program ? { program: { contains: program, mode: "insensitive" as const } } : {}),
    },
    orderBy: [{ cycleId: "asc" }, { program: "asc" }, { position: "asc" }],
    take: 200,
    include: { application: { include: { applicant: { select: { firstName: true, lastName: true } } } } },
  });
  const cycles = await prisma.applicationCycle.findMany({ orderBy: { opensAt: "desc" }, select: { id: true, code: true } });

  async function promoteAction(formData: FormData) {
    "use server";
    await requireRole("ADMIN", "ADMISSIONS_OFFICER");
    const cId = String(formData.get("cycleId"));
    const prog = String(formData.get("program"));
    const count = Number(formData.get("count") || 1);
    await promoteFromWaitlist(cId, prog, count);
  }

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Waitlists</h1>
      <form method="get" className="flex flex-wrap items-end gap-2">
        <label className="block space-y-1 text-sm">Cycle<select name="cycleId" defaultValue={cycleId ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm"><option value="">All</option>{cycles.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
        <label className="block space-y-1 text-sm">Program<input name="program" defaultValue={program ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" /></label>
        <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Filter</button>
      </form>
      <div className="space-y-2">
        {rows.map((w) => (
          <div key={w.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <Badge variant="outline">#{w.position}</Badge>
            <span className="font-medium">{w.application.applicant.lastName}, {w.application.applicant.firstName}</span>
            <span className="text-muted-foreground">{w.application.applicationNumber} · {w.program}</span>
            <span className="ml-auto"><WaitlistActions applicationId={w.applicationId} /></span>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No active waitlist entries.</p>}
      </div>
      <form action={promoteAction} className="flex flex-wrap items-end gap-2 rounded-md border p-3">
        <p className="w-full text-sm font-medium">Manual promotion</p>
        <label className="block space-y-1 text-sm">Cycle<select name="cycleId" required className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">{cycles.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
        <label className="block space-y-1 text-sm">Program<input name="program" required className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" /></label>
        <label className="block space-y-1 text-sm">Count<input name="count" type="number" min={1} defaultValue={1} className="flex h-9 w-24 rounded-md border border-input bg-transparent px-2 text-sm" /></label>
        <button type="submit" className="inline-flex h-9 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground">Promote next</button>
      </form>
    </section>
  );
}

export default function AdmissionsWaitlistPage(props: Parameters<typeof AdmissionsWaitlistPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AdmissionsWaitlistPageContent {...props} />
    </Suspense>
  );
}
