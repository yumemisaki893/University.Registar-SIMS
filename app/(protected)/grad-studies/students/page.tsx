import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { EnrollGraduateForm } from "@/components/phase13/forms";

async function GraduateStudentsPageContent() {
  await requireRole("ADMIN", "GRADUATE_STUDIES_DIRECTOR", "THESIS_ADVISOR", "REGISTRAR");
  const [rows, students, programs] = await Promise.all([
    prisma.graduateStudent.findMany({
      orderBy: { createdAt: "desc" }, take: 100,
      include: {
        student: { select: { studentId: true, firstName: true, lastName: true } },
        graduateProgram: { select: { code: true } },
        adviser: { select: { lastName: true } },
      },
    }).catch(() => []),
    prisma.student.findMany({ where: { softDeleted: false, status: "ACTIVE", isGraduateStudent: false }, orderBy: { lastName: "asc" }, take: 200, select: { id: true, studentId: true, firstName: true, lastName: true } }).catch(() => []),
    prisma.graduateProgram.findMany({ where: { isActive: true }, select: { id: true, code: true, name: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Graduate Students ({rows.length})</h1>
      <EnrollGraduateForm
        students={students.map((s) => ({ id: s.id, label: `${s.lastName}, ${s.firstName} (${s.studentId})` }))}
        programs={programs.map((p) => ({ id: p.id, label: `${p.code} — ${p.name}` }))}
      />
      <div className="space-y-2">
        {rows.map((g) => (
          <div key={g.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <Link className="font-medium underline" href={`/grad-studies/students/${g.id}`}>{g.student.lastName}, {g.student.firstName} ({g.student.studentId})</Link>
            <Badge variant="outline">{g.graduateProgram.code}</Badge>
            <Badge>{g.thesisStage.replace(/_/g, " ")}</Badge>
            <Badge variant={g.comprehensiveExamStatus === "PASSED" ? "default" : "secondary"}>Comp: {g.comprehensiveExamStatus}</Badge>
            {g.adviser && <span className="text-muted-foreground">Adviser: {g.adviser.lastName}</span>}
            {g.residencyExpiresAt && g.residencyExpiresAt < new Date() && <Badge variant="destructive">residency expired</Badge>}
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No graduate students enrolled.</p>}
      </div>
    </section>
  );
}

export default function GraduateStudentsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <GraduateStudentsPageContent />
    </Suspense>
  );
}
