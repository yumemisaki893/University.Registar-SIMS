import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { AssignCoordinatorButton, ChapterForm } from "@/components/phase13/forms";

async function AlumniChaptersPageContent() {
  await requireRole("ADMIN", "ALUMNI_RELATIONS_OFFICER", "REGISTRAR");
  const [chapters, alumni] = await Promise.all([
    prisma.alumniChapter.findMany({
      orderBy: { name: "asc" },
      include: { coordinator: { include: { student: { select: { firstName: true, lastName: true } } } } },
    }).catch(() => []),
    prisma.alumniRecord.findMany({ take: 100, include: { student: { select: { firstName: true, lastName: true, studentId: true } } } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Alumni Chapters</h1>
      <ChapterForm />
      <div className="space-y-2">
        {chapters.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{c.name}</span>
            <Badge variant="outline">{c.region}, {c.country}</Badge>
            <span className="text-muted-foreground">{c.memberCount} members{c.coordinator ? ` · Coordinator: ${c.coordinator.student.lastName}` : " · no coordinator"}</span>
            <span className="ml-auto"><AssignCoordinatorButton chapterId={c.id} alumni={alumni.map((a) => ({ id: a.id, label: `${a.student.lastName}, ${a.student.firstName} (${a.student.studentId})` }))} /></span>
          </div>
        ))}
        {chapters.length === 0 && <p className="text-sm text-muted-foreground">No chapters yet.</p>}
      </div>
    </section>
  );
}

export default function AlumniChaptersPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AlumniChaptersPageContent />
    </Suspense>
  );
}
