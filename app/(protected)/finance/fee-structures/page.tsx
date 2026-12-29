import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { FeeStructureForm, CloneFeeStructure } from "@/components/finance/finance-clients";
import { formatCurrency } from "@/lib/finance/money";

async function FeeStructuresPageContent() {
  await requireRole("FINANCE", "ADMIN", "REGISTRAR");
  const [rows, programs] = await Promise.all([
    prisma.feeStructure.findMany({ orderBy: [{ academicYear: "desc" }, { program: "asc" }], include: { feeItems: true } }),
    prisma.student.findMany({ distinct: ["program"], select: { program: true } }),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Fee Structures</h1>
      <FeeStructureForm programs={programs.map((p) => p.program)} />
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.id} className="rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{r.program}{r.yearLevel ? ` · Year ${r.yearLevel}` : " · all years"}</span>
              <Badge variant="outline">AY {r.academicYear}</Badge>
              {!r.isActive && <Badge variant="destructive">inactive</Badge>}
              <span>{formatCurrency(r.tuitionPerUnit.toFixed(2))}/unit</span>
              <span className="ml-auto"><CloneFeeStructure id={r.id} /></span>
            </div>
            <ul className="mt-1 text-muted-foreground">
              {r.feeItems.map((f) => <li key={f.id}>{f.code} — {f.name}: {formatCurrency(f.amount.toFixed(2))}{f.perUnit ? " × units" : ""}{f.mandatory ? "" : " (optional)"}</li>)}
            </ul>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No fee structures — assessment will throw NO_FEE_STRUCTURE until one exists.</p>}
      </div>
    </section>
  );
}

export default function FeeStructuresPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <FeeStructuresPageContent />
    </Suspense>
  );
}
