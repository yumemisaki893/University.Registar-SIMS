import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { AssignHeadForm, CollegeForm, DeactivateCollegeButton } from "@/components/governance/forms";
import { getCollege } from "@/lib/governance/departments";

async function IctCollegeDetailPageContent({ params }: PageProps<"/ict/colleges/[id]">) {
  await requireRole("ICT_ADMIN", "ICT_SENIOR", "ADMIN", "DEPARTMENT_ADMIN", "REGISTRAR_DIRECTOR");
  const { id } = await params;
  const college = await getCollege(id).catch(() => null);
  if (!college) return <p className="text-sm text-destructive">College not found.</p>;
  const [campuses, faculty] = await Promise.all([
    prisma.institutionCampus.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
    prisma.faculty.findMany({ where: { isActive: true }, orderBy: { lastName: "asc" }, take: 100, select: { id: true, firstName: true, lastName: true } }).catch(() => []),
  ]);
  const c = college as unknown as {
    id: string; code: string; name: string; type: string; isActive: boolean;
    campus: { code: string } | null; head: { firstName: string; lastName: string } | null;
    programs: Array<{ id: string; name: string; code: string }>;
    children: Array<{ id: string; code: string; name: string }>;
    parent: { id: string; code: string; name: string } | null;
    _count: { students: number; faculty: number; sections: number; subjects: number };
  };
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{c.name}</h1>
        <Badge variant="outline">{c.code}</Badge>
        <Badge>{c.type}</Badge>
        <Badge variant="secondary">{c.campus?.code}</Badge>
        {!c.isActive && <Badge variant="destructive">INACTIVE</Badge>}
        <DeactivateCollegeButton id={c.id} />
      </div>
      <p className="text-sm text-muted-foreground">
        {c._count.students} students · {c._count.faculty} faculty · {c._count.sections} sections · {c._count.subjects} subjects
        {c.head ? ` · Head: ${c.head.lastName}, ${c.head.firstName}` : " · No head assigned"}
        {c.parent ? <> · Parent: <Link className="underline" href={`/ict/colleges/${c.parent.id}`}>{c.parent.code}</Link></> : null}
      </p>
      <AssignHeadForm collegeId={c.id} faculty={faculty.map((f) => ({ id: f.id, label: `${f.lastName}, ${f.firstName}` }))} />
      <CollegeForm campuses={campuses} parentId={c.id} />
      {c.children.length > 0 && (
        <div className="space-y-1">
          <h2 className="font-semibold">Sub-departments</h2>
          {c.children.map((ch) => <p key={ch.id} className="text-sm"><Link className="underline" href={`/ict/colleges/${ch.id}`}>{ch.code} — {ch.name}</Link></p>)}
        </div>
      )}
      <div className="space-y-1">
        <h2 className="font-semibold">Programs</h2>
        {c.programs.map((p) => <p key={p.id} className="text-sm"><Link className="underline" href={`/ict/programs/${p.id}/campuses`}>{p.name}</Link> <span className="text-muted-foreground">({p.code})</span></p>)}
        {c.programs.length === 0 && <p className="text-sm text-muted-foreground">No programs.</p>}
      </div>
    </section>
  );
}

export default function IctCollegeDetailPage(props: Parameters<typeof IctCollegeDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IctCollegeDetailPageContent {...props} />
    </Suspense>
  );
}
