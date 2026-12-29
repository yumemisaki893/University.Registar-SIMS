import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ExtensionProgramForm } from "@/components/research/forms2";

async function ExtensionProgramsPageContent() {
  await requireRole("EXTENSION_DIRECTOR", "ADMIN", "DEPARTMENT_HEAD", "FACULTY", "ICT_SENIOR");
  const [programs, departments, campuses, faculty, centers] = await Promise.all([
    prisma.extensionProgram.findMany({ orderBy: { createdAt: "desc" }, take: 100, include: { _count: { select: { activities: true, beneficiaries: true } } } }).catch(() => []),
    prisma.department.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
    prisma.institutionCampus.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
    prisma.faculty.findMany({ where: { isActive: true }, orderBy: { lastName: "asc" }, take: 100, select: { id: true, firstName: true, lastName: true } }).catch(() => []),
    prisma.researchCenter.findMany({ where: { isActive: true }, orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Extension Programs</h1>
      <ExtensionProgramForm departments={departments} campuses={campuses} faculty={faculty.map((f) => ({ id: f.id, label: `${f.lastName}, ${f.firstName}` }))} centers={centers} />
      <div className="space-y-2">
        {programs.map((p) => (
          <Link key={p.id} href={`/extension/programs/${p.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{p.name}</span>
            <Badge variant="outline">{p.code}</Badge>
            <Badge>{String(p.status).replace(/_/g, " ")}</Badge>
            <span className="text-muted-foreground">{String(p.thematicArea).replace(/_/g, " ")} · {p._count.activities} activities · {p._count.beneficiaries} beneficiaries{p.targetBeneficiaries ? ` / target ${p.targetBeneficiaries}` : ""}</span>
          </Link>
        ))}
        {programs.length === 0 && <p className="text-sm text-muted-foreground">No programs yet.</p>}
      </div>
    </section>
  );
}

export default function ExtensionProgramsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ExtensionProgramsPageContent />
    </Suspense>
  );
}
