import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { assertCampusAccess, assertDepartmentAccess } from "@/lib/governance/scope";
import type { Role } from "@/generated/prisma/client";

async function FacultyDepartmentPageContent() {
  const actor = await requireRole("FACULTY", "DEPARTMENT_HEAD", "DEPARTMENT_ADMIN");
  const faculty = actor.role === "FACULTY"
    ? await prisma.faculty.findFirst({ where: { userId: actor.id }, select: { id: true, departmentId: true, campusId: true } }).catch(() => null)
    : null;
  const deptId = faculty?.departmentId ?? null;
  if (deptId) await assertDepartmentAccess(actor, deptId).catch(() => undefined);
  if (faculty?.campusId) await assertCampusAccess({ id: actor.id, role: actor.role as Role }, faculty.campusId).catch(() => undefined);
  const term = await prisma.term.findFirst({ where: { active: true }, select: { id: true, code: true } }).catch(() => null);
  const [dept, sections] = await Promise.all([
    deptId ? prisma.department.findUnique({ where: { id: deptId }, select: { code: true, name: true } }).catch(() => null) : Promise.resolve(null),
    prisma.section.findMany({
      where: {
        ...(term ? { termId: term.id } : {}),
        ...(deptId ? { departmentId: deptId } : {}),
      },
      orderBy: { sectionCode: "asc" },
      take: 200,
      include: { subject: { select: { code: true, title: true } }, campus: { select: { code: true } } },
    }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Department Sections{term ? ` — ${term.code}` : ""}</h1>
      <p className="text-sm text-muted-foreground">
        {dept ? `${dept.code} · ${dept.name} · ` : ""}Read-only view of sections in your department for the current term. Students in these sections are those assigned by the registrar; grades stay with section faculty.
      </p>
      <div className="space-y-1">
        {sections.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{s.subject.code} {s.sectionCode}</span>
            <span className="text-muted-foreground">{s.subject.title}</span>
            <Badge variant="outline">{s.campus?.code ?? "—"}</Badge>
            <span className="text-muted-foreground">{s.enrolledCount}/{s.capacity}</span>
          </div>
        ))}
        {sections.length === 0 && <p className="text-sm text-muted-foreground">No sections in your department this term (or no department assigned to your faculty record).</p>}
      </div>
    </section>
  );
}

export default function FacultyDepartmentPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <FacultyDepartmentPageContent />
    </Suspense>
  );
}
