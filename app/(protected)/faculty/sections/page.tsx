import { Suspense } from "react";
import Link from "next/link";
import { getCurrentFaculty } from "@/lib/faculty/actions";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function FacultySectionsPageContent({ searchParams }: PageProps<"/faculty/sections">) {
  const faculty = await getCurrentFaculty();
  const sp = await searchParams;
  const termId = typeof sp?.termId === "string" ? sp.termId : undefined;
  const activeTerm = await prisma.term.findFirst({ where: { active: true } });
  const effectiveTerm = termId ?? activeTerm?.id;
  const terms = await prisma.term.findMany({ orderBy: { startDate: "desc" }, select: { id: true, code: true } });
  const sections = await prisma.section.findMany({
    where: { facultyId: faculty.id, ...(effectiveTerm ? { termId: effectiveTerm } : {}) },
    orderBy: [{ term: { startDate: "desc" } }, { subject: { code: "asc" } }],
    include: { subject: true, term: true, gradeSubmissions: { orderBy: { submittedAt: "desc" }, take: 1 } },
  });
  const grouped = new Map<string, typeof sections>();
  for (const s of sections) grouped.set(s.term.code, [...(grouped.get(s.term.code) ?? []), s]);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">My Sections</h1>
        <form method="get" className="ml-auto">
          <select name="termId" defaultValue={effectiveTerm ?? ""} className="h-9 rounded-md border border-input bg-transparent px-2 text-sm" aria-label="Term">
            <option value="">All terms</option>
            {terms.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}
          </select>
          <button type="submit" className="ml-1 inline-flex h-9 items-center rounded-md border px-3 text-sm">Filter</button>
        </form>
      </div>
      {[...grouped.entries()].map(([termCode, rows]) => (
        <div key={termCode} className="space-y-2">
          <h2 className="font-semibold">{termCode}</h2>
          <div className="overflow-auto rounded-md border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="p-2">Subject</th><th className="p-2">Section</th><th className="p-2">Schedule</th><th className="p-2">Room</th><th className="p-2">Enrolled</th><th className="p-2">Grades</th><th className="p-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => {
                  const schedule = (s.scheduleJson as { day: string; start: string; end: string }[]).map((x) => `${x.day} ${x.start}–${x.end}`).join(", ");
                  const submission = s.gradeSubmissions[0];
                  return (
                    <tr key={s.id} className="border-b last:border-0">
                      <td className="p-2">{s.subject.code} — {s.subject.title}</td>
                      <td className="p-2">{s.sectionCode}</td>
                      <td className="p-2">{schedule}</td>
                      <td className="p-2">{s.room ?? "—"}</td>
                      <td className="p-2">{s.enrolledCount}/{s.capacity}</td>
                      <td className="p-2">
                        <Badge variant={submission?.status === "APPROVED" ? "default" : submission?.status === "PENDING" ? "secondary" : "outline"}>
                          {s.gradeLocked ? "submitted" : submission?.status ?? "not submitted"}
                        </Badge>
                      </td>
                      <td className="p-2"><Link className="underline" href={`/faculty/sections/${s.id}`}>Open workspace</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
      {sections.length === 0 && <p className="text-sm text-muted-foreground">No sections assigned.</p>}
    </section>
  );
}

export default function FacultySectionsPage(props: Parameters<typeof FacultySectionsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <FacultySectionsPageContent {...props} />
    </Suspense>
  );
}
