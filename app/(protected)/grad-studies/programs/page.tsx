import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { GraduateProgramForm } from "@/components/phase13/forms";

async function GraduateProgramsPageContent() {
  await requireRole("ADMIN", "GRADUATE_STUDIES_DIRECTOR", "REGISTRAR");
  const rows = await prisma.graduateProgram.findMany({ orderBy: { code: "asc" }, include: { _count: { select: { students: true } } } }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Graduate Programs</h1>
      <GraduateProgramForm />
      <div className="space-y-2">
        {rows.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-mono font-medium">{p.code}</span>
            <span>{p.name}</span>
            <Badge variant="outline">{p.degreeType}</Badge>
            <span className="text-muted-foreground">min {p.minUnitsCoursework}u coursework · thesis {p.thesisRequired ? "required" : "optional"} · comp exam {p.comprehensiveExamRequired ? "required" : "—"} · {p._count.students} students</span>
            {p.publicationRequirement && <span className="text-xs text-muted-foreground">Publication: {p.publicationRequirement}</span>}
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No graduate programs.</p>}
      </div>
    </section>
  );
}

export default function GraduateProgramsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <GraduateProgramsPageContent />
    </Suspense>
  );
}
