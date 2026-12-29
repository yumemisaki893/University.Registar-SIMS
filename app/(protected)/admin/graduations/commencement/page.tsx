import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { PrintButton } from "@/components/graduation/print-button";

async function CommencementPageContent({ searchParams }: PageProps<"/admin/graduations/commencement">) {
  await requireRole("ADMIN", "REGISTRAR");
  const sp = await searchParams;
  const ay = typeof sp?.academicYear === "string" ? sp.academicYear : undefined;
  const rows = await prisma.graduationApplication.findMany({
    where: { status: "GRADUATED", ...(ay ? { academicYear: ay } : {}) },
    include: { student: { select: { firstName: true, lastName: true, program: true } } },
  });
  const honorsRank = (h: string | null) => (h === "Summa Cum Laude" ? 0 : h === "Magna Cum Laude" ? 1 : h === "Cum Laude" ? 2 : 3);
  const sorted = [...rows].sort((a, b) => {
    const pa = a.degreeTitle ?? a.student.program;
    const pb = b.degreeTitle ?? b.student.program;
    return pa.localeCompare(pb) || honorsRank(a.honors) - honorsRank(b.honors) || a.student.lastName.localeCompare(b.student.lastName);
  });
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [
    "program,inlineHonors,lastName,firstName,degreeTitle,academicYear,graduatedAt",
    ...sorted.map((r) => [r.degreeTitle ?? r.student.program, r.honors ?? "", r.student.lastName, r.student.firstName, r.degreeTitle ?? r.student.program, r.academicYear, r.graduatedAt?.toISOString() ?? ""].map(esc).join(",")),
  ].join("\n");

  return (
    <section className="space-y-4 print:p-0">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <h1 className="text-xl font-semibold">Commencement Program</h1>
        <form method="get" className="ml-auto inline-flex items-end gap-2">
          <label className="block space-y-1 text-sm">Academic year<input name="academicYear" defaultValue={ay ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" placeholder="2026-2027" /></label>
          <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Filter</button>
        </form>
        <a className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="commencement.csv">Download CSV</a>
        <PrintButton />
      </div>
      <p className="text-sm text-muted-foreground print:hidden">{sorted.length} graduate(s){ay ? ` · AY ${ay}` : ""} — sorted by program → honors → name.</p>
      <div className="space-y-6">
        {[...new Set(sorted.map((r) => r.degreeTitle ?? r.student.program))].map((program) => (
          <div key={program}>
            <h2 className="text-lg font-semibold">{program}</h2>
            <ol className="mt-1 list-decimal space-y-0.5 pl-6 text-sm">
              {sorted.filter((r) => (r.degreeTitle ?? r.student.program) === program).map((r) => (
                <li key={r.id}>{r.student.lastName}, {r.student.firstName}{r.honors ? ` — ${r.honors}` : ""}</li>
              ))}
            </ol>
          </div>
        ))}
        {sorted.length === 0 && <p className="text-sm text-muted-foreground">No graduates yet.</p>}
      </div>
    </section>
  );
}

export default function CommencementPage(props: Parameters<typeof CommencementPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CommencementPageContent {...props} />
    </Suspense>
  );
}
