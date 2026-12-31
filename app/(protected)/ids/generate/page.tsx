import { Suspense } from "react";
import { getTemplates } from "@/lib/id/actions";
import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { GeneratorClient, type StudentOption, type TemplateOption } from "@/components/id/generator-client";
import { ForbiddenBoundary } from "@/components/layout/forbidden";
import { canGenerateIds } from "@/lib/id/generator-access";

async function GenerateIdPageContent() {
  const user = await getCurrentUser();
  if (!user) return <ForbiddenBoundary forbidden />;

  const [tplRes, studentRow] = await Promise.all([
    getTemplates(),
    (async () => {
      if (user.role !== "STUDENT") return null;
      const me = await prisma.user.findUnique({ where: { id: user.id }, select: { linkedStudentId: true } });
      if (!me?.linkedStudentId) return null;
      return prisma.student.findUnique({
        where: { id: me.linkedStudentId },
        select: { id: true, studentId: true, lrn: true, firstName: true, lastName: true, middleName: true, suffix: true, program: true, yearLevel: true, photoUrl: true, publicVerifyToken: true },
      });
    })(),
  ]);

  const templates = tplRes.ok ? (tplRes.data as unknown as TemplateOption[]) : [];
  const initialStudent: StudentOption | null = studentRow
    ? { ...studentRow, middleName: studentRow.middleName ?? null, suffix: studentRow.suffix ?? null, photoUrl: studentRow.photoUrl ?? null }
    : null;

  // Students see only the default template (enforced again in getTemplates()).
  const visible = user.role === "STUDENT" ? templates.filter((t) => t.isDefault) : templates;

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">3D ID Generator</h1>
      <GeneratorClient templates={visible} initialStudent={initialStudent} canPickStudent={user.role !== "STUDENT"} canGenerate={canGenerateIds(user.role)} isStudent={user.role === "STUDENT"} />
    </section>
  );
}

export default function GenerateIdPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <GenerateIdPageContent />
    </Suspense>
  );
}
