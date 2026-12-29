import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { SubjectsClient, type SubjectRow } from "@/components/admin/subjects-client";

async function SubjectsPageContent() {
  await requireRole("ADMIN", "REGISTRAR");
  const [subjects, outcomes] = await Promise.all([
    prisma.subject.findMany({
      orderBy: { code: "asc" },
      include: { prerequisites: { select: { prereqSubjectId: true, minGrade: true, isCorequisite: true } } },
    }),
    prisma.programOutcome.findMany({ orderBy: { code: "asc" }, select: { code: true, label: true } }),
  ]);
  const rows: SubjectRow[] = subjects.map((s) => ({
    id: s.id,
    code: s.code,
    title: s.title,
    units: s.units,
    program: s.program,
    curriculumVersion: s.curriculumVersion,
    yearLevel: s.yearLevel,
    termOffered: s.termOffered,
    outcomeMappingsJson: (s.outcomeMappingsJson as SubjectRow["outcomeMappingsJson"]) ?? null,
    prerequisites: s.prerequisites,
  }));
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Subjects, Outcomes & Prerequisites</h1>
      <SubjectsClient subjects={rows} outcomes={outcomes} />
    </section>
  );
}

export default function SubjectsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <SubjectsPageContent />
    </Suspense>
  );
}
