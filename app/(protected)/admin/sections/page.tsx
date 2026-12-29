import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { SectionsClient } from "@/components/admin/sections-client";

async function SectionsPageContent() {
  await requireRole("ADMIN", "REGISTRAR");
  const [subjects, terms, sections] = await Promise.all([
    prisma.subject.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, title: true } }),
    prisma.term.findMany({ orderBy: { startDate: "desc" }, select: { id: true, code: true } }),
    prisma.section.findMany({
      orderBy: [{ term: { startDate: "desc" } }, { subject: { code: "asc" } }],
      include: { subject: { select: { code: true } }, term: { select: { code: true } } },
    }),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Sections</h1>
      <SectionsClient
        subjects={subjects}
        terms={terms}
        sections={sections.map((s) => ({
          id: s.id,
          subjectCode: s.subject.code,
          termCode: s.term.code,
          sectionCode: s.sectionCode,
          instructor: s.instructor,
          room: s.room,
          capacity: s.capacity,
          enrolledCount: s.enrolledCount,
          isActive: s.isActive,
          schedule: s.scheduleJson as { day: string; start: string; end: string }[],
        }))}
      />
    </section>
  );
}

export default function SectionsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <SectionsPageContent />
    </Suspense>
  );
}
