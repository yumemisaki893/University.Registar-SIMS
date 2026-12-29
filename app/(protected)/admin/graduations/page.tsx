import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

const STATUSES = ["APPLIED", "CLEARANCE_PENDING", "CLEARANCE_COMPLETE", "COMMITTEE_ENDORSED", "REGISTRAR_APPROVED", "BOARD_APPROVED", "GRADUATED", "WITHDRAWN", "REJECTED"] as const;

async function GraduationsPageContent({ searchParams }: PageProps<"/admin/graduations">) {
  await requireRole("ADMIN", "REGISTRAR");
  const sp = await searchParams;
  const status = typeof sp?.status === "string" ? sp.status : undefined;
  const ay = typeof sp?.academicYear === "string" ? sp.academicYear : undefined;
  const rows = await prisma.graduationApplication.findMany({
    where: {
      ...(status ? { status: status as never } : {}),
      ...(ay ? { academicYear: ay } : {}),
    },
    orderBy: { appliedAt: "desc" },
    take: 500,
    include: { student: { select: { studentId: true, firstName: true, lastName: true, program: true } } },
  });

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Graduation Applications</h1>
        <Link className="ml-auto text-sm underline" href="/admin/graduations/commencement">Commencement program</Link>
      </div>
      <form method="get" className="flex flex-wrap items-end gap-2 rounded-md border p-3">
        <label className="block space-y-1 text-sm">Status
          <select name="status" defaultValue={status ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="">All</option>
            {STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label className="block space-y-1 text-sm">Academic year<input name="academicYear" defaultValue={ay ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" placeholder="2026-2027" /></label>
        <button type="submit" className="inline-flex h-9 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground">Filter</button>
      </form>
      <div className="space-y-2">
        {rows.map((r) => (
          <Link key={r.id} href={`/admin/graduations/${r.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm hover:bg-accent">
            <span className="font-medium">{r.student.lastName}, {r.student.firstName} ({r.student.studentId})</span>
            <span className="text-muted-foreground">{r.student.program} · AY {r.academicYear}</span>
            <Badge variant={r.status === "GRADUATED" ? "default" : r.status === "REJECTED" || r.status === "WITHDRAWN" ? "destructive" : "secondary"}>{r.status}</Badge>
            {r.honors && <Badge>{r.honors}</Badge>}
            <span className="ml-auto text-muted-foreground">{r.appliedAt.toISOString().slice(0, 10)}</span>
          </Link>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No applications match.</p>}
      </div>
    </section>
  );
}

export default function GraduationsPage(props: Parameters<typeof GraduationsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <GraduationsPageContent {...props} />
    </Suspense>
  );
}
