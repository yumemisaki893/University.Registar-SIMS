import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";

async function EnrollmentByCampusPageContent() {
  await requireRole("ADMIN", "REGISTRAR", "REGISTRAR_DIRECTOR", "INSTITUTIONAL_RESEARCHER");
  const [campuses, students, offerings] = await Promise.all([
    prisma.institutionCampus.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }).catch(() => []),
    prisma.student.findMany({ where: { softDeleted: false }, select: { program: true, campusId: true, departmentId: true, status: true } }).catch(() => []),
    prisma.programCampusOffering.findMany({ where: { isActive: true }, include: { program: { select: { name: true, code: true } } } }).catch(() => []),
  ]);
  const offeredAt = new Map<string, Set<string>>();
  for (const o of offerings) {
    const key = `${o.program.name}|${o.program.code}`;
    if (!offeredAt.has(key)) offeredAt.set(key, new Set());
    offeredAt.get(key)!.add(o.campusId);
  }
  const campusName = new Map(campuses.map((c) => [c.id, `${c.code} — ${c.name}`]));
  const counts = new Map<string, number>();
  const violations: string[] = [];
  for (const s of students) {
    const key = `${s.campusId ?? "unassigned"}|${s.program}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    if (s.campusId) {
      const offered = offeredAt.get(`${s.program}|${s.program}`) ?? offeredAt.get(`${s.program}|${s.program.replace(/[^A-Za-z0-9]+/g, "-").toUpperCase().slice(0, 40)}`);
      // Program rows are keyed by name; check any offering set containing this campus for the program name.
      const hasOffering = [...offeredAt.entries()].some(([k, set]) => k.startsWith(`${s.program}|`) && set.has(s.campusId as string));
      if (!hasOffering && offeredAt.size > 0) violations.push(`${s.program} @ ${campusName.get(s.campusId) ?? s.campusId}`);
    }
  }
  const rows = [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Enrollment by Campus</h1>
      <p className="text-sm text-muted-foreground">Headcount from Student.campusId × program. Cached report tag: enrollment-by-campus.</p>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th className="p-2">Campus</th><th className="p-2">Program</th><th className="p-2">Students</th></tr></thead>
          <tbody>
            {rows.map(([key, n]) => {
              const [campusId, program] = key.split("|");
              return <tr key={key} className="border-b last:border-0"><td className="p-2">{campusId === "unassigned" ? "Unassigned" : (campusName.get(campusId) ?? campusId)}</td><td className="p-2">{program}</td><td className="p-2">{n}</td></tr>;
            })}
          </tbody>
        </table>
      </div>
      {violations.length > 0 && (
        <div className="rounded-md border border-amber-400 p-3 text-sm">
          <p className="font-medium">Students whose campus does not offer their program ({new Set(violations).size} program/campus pairs):</p>
          {[...new Set(violations)].slice(0, 50).map((v) => <p key={v}>{v}</p>)}
        </div>
      )}
    </section>
  );
}

export default function EnrollmentByCampusPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <EnrollmentByCampusPageContent />
    </Suspense>
  );
}
