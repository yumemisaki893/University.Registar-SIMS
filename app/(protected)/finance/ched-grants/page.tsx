import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ChedExportButtons } from "@/components/finance/ched-export";

async function ChedGrantsPageContent({ searchParams }: PageProps<"/finance/ched-grants">) {
  await requireRole("FINANCE", "ADMIN", "REGISTRAR");
  const sp = await searchParams;
  const unliquidatedOnly = sp?.unliquidated === "1";
  const ay = typeof sp?.academicYear === "string" ? sp.academicYear : undefined;
  const rows = await prisma.scholarshipGrant.findMany({
    where: {
      scholarship: { sponsor: "CHED" },
      ...(ay ? { academicYear: ay } : {}),
      ...(unliquidatedOnly ? { status: { notIn: ["LIQUIDATED", "REJECTED", "CANCELLED"] } } : {}),
    },
    orderBy: { appliedAt: "desc" },
    take: 500,
    include: { scholarship: { select: { code: true } }, student: { select: { studentId: true, firstName: true, lastName: true } } },
  });

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">CHED Grants — TES / TDP / RA 10931</h1>
      <p className="max-w-prose text-sm text-muted-foreground">
        RA 10931 mode is driven by <code>INSTITUTION_TYPE</code> (current: <strong>{process.env.INSTITUTION_TYPE ?? "PRIVATE"}</strong>).
        SUC/LUC beneficiaries get tuition zeroed as FHE coverage at assessment time; private HEI TES beneficiaries
        receive the subsidy against their assessment. Liquidation reports are manual-upload artifacts for CHED.
      </p>
      <ChedExportButtons academicYear={ay} />
      <form method="get" className="flex flex-wrap items-end gap-2">
        <label className="block space-y-1 text-sm">Academic year<input name="academicYear" defaultValue={ay ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" placeholder="2026-2027" /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="unliquidated" value="1" defaultChecked={unliquidatedOnly} /> Unliquidated only</label>
        <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Filter</button>
        <Link className="text-sm underline" href="/finance/grants">All grants queue</Link>
      </form>
      <div className="space-y-2">
        {rows.map((g) => {
          const pastDue = g.liquidationDueAt !== null && g.liquidationDueAt < new Date() && g.status !== "LIQUIDATED";
          return (
            <div key={g.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
              <span className="font-medium">{g.scholarship.code}</span>
              <span>{g.student?.lastName ?? '—'}, {g.student?.firstName ?? '—'} ({g.student?.studentId ?? '—'})</span>
              <Badge variant={pastDue ? "destructive" : g.status === "LIQUIDATED" ? "default" : "secondary"}>{g.status}{pastDue ? " · PAST DUE" : ""}</Badge>
              <span className="text-muted-foreground">AY {g.academicYear}{g.disbursedAmount ? ` · disbursed ${g.disbursedAmount.toFixed(2)}` : ""}{g.liquidationDueAt ? ` · liquidation due ${g.liquidationDueAt.toISOString().slice(0, 10)}` : ""}</span>
            </div>
          );
        })}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No CHED grants match.</p>}
      </div>
    </section>
  );
}

export default function ChedGrantsPage(props: Parameters<typeof ChedGrantsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ChedGrantsPageContent {...props} />
    </Suspense>
  );
}
