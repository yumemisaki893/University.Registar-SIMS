import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function AlumniListPageContent({ searchParams }: PageProps<"/admin/alumni">) {
  await requireRole("ADMIN", "REGISTRAR");
  const sp = await searchParams;
  const program = typeof sp?.program === "string" ? sp.program : undefined;
  const honors = typeof sp?.honors === "string" ? sp.honors : undefined;
  const consent = typeof sp?.consent === "string" ? sp.consent : undefined;
  const rows = await prisma.alumniRecord.findMany({
    where: {
      ...(program ? { student: { program } } : {}),
      ...(honors ? { honors } : {}),
      ...(consent === "1" ? { consentToContact: true } : consent === "0" ? { consentToContact: false } : {}),
    },
    orderBy: { graduatedAt: "desc" },
    take: 500,
    include: { student: { select: { studentId: true, firstName: true, lastName: true } }, curriculum: { select: { program: true, version: true } } },
  });
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [
    "studentId,lastName,firstName,program,degreeTitle,honors,graduatedAt,currentEmail,employer,jobTitle,consentToContact",
    ...rows.map((r) => [r.student.studentId, r.student.lastName, r.student.firstName, r.curriculum.program, r.degreeTitle, r.honors ?? "", r.graduatedAt.toISOString(), r.currentEmail ?? "", r.employer ?? "", r.jobTitle ?? "", r.consentToContact].map(esc).join(",")),
  ].join("\n");

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Alumni ({rows.length})</h1>
        <a className="ml-auto inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download="alumni.csv">Export CSV</a>
      </div>
      <form method="get" className="flex flex-wrap items-end gap-2 rounded-md border p-3">
        <label className="block space-y-1 text-sm">Program<input name="program" defaultValue={program ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" /></label>
        <label className="block space-y-1 text-sm">Honors<input name="honors" defaultValue={honors ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" placeholder="Cum Laude" /></label>
        <label className="block space-y-1 text-sm">Consent
          <select name="consent" defaultValue={consent ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="">any</option><option value="1">consented</option><option value="0">not consented</option>
          </select>
        </label>
        <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Filter</button>
      </form>
      <div className="space-y-2">
        {rows.map((r) => (
          <Link key={r.id} href={`/alumni/${r.studentId}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm hover:bg-accent">
            <span className="font-medium">{r.student.lastName}, {r.student.firstName} ({r.student.studentId})</span>
            <span className="text-muted-foreground">{r.degreeTitle} · {r.graduatedAt.toISOString().slice(0, 10)}</span>
            {r.honors && <Badge>{r.honors}</Badge>}
            <span className="text-muted-foreground">{r.employer ?? ""}</span>
          </Link>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No alumni yet.</p>}
      </div>
    </section>
  );
}

export default function AlumniListPage(props: Parameters<typeof AlumniListPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AlumniListPageContent {...props} />
    </Suspense>
  );
}
