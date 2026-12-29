import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { AttachCampusForm, DetachCampusButton } from "@/components/governance/forms";
import { listProgramCampuses } from "@/lib/governance/departments";

async function IctProgramCampusesPageContent({ params }: PageProps<"/ict/programs/[id]/campuses">) {
  await requireRole("ICT_ADMIN", "ICT_SENIOR", "ADMIN", "DEPARTMENT_ADMIN");
  const { id } = await params;
  const program = await prisma.program.findUnique({ where: { id }, include: { department: { select: { code: true, name: true } } } }).catch(() => null);
  if (!program) return <p className="text-sm text-destructive">Program not found.</p>;
  const [offerings, campuses] = await Promise.all([
    listProgramCampuses(id).catch(() => []),
    prisma.institutionCampus.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">{program.name}</h1>
      <p className="text-sm text-muted-foreground">{program.department.code} — {program.department.name} · ProgramCampusOffering is the source of truth for campus validity at enrollment.</p>
      <AttachCampusForm programId={id} campuses={campuses} />
      <div className="space-y-2">
        {(offerings as Array<{ id: string; isActive: boolean; openingYear: number | null; campus: { code: string; name: string } }>).map((o) => (
          <div key={o.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{o.campus.code}</span>
            <span className="text-muted-foreground">{o.campus.name}{o.openingYear ? ` · since ${o.openingYear}` : ""}</span>
            <Badge variant={o.isActive ? "default" : "secondary"}>{o.isActive ? "OFFERED" : "NOT OFFERED"}</Badge>
            {o.isActive && <DetachCampusButton offeringId={o.id} />}
          </div>
        ))}
        {offerings.length === 0 && <p className="text-sm text-muted-foreground">No campus offerings mapped yet.</p>}
      </div>
    </section>
  );
}

export default function IctProgramCampusesPage(props: Parameters<typeof IctProgramCampusesPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IctProgramCampusesPageContent {...props} />
    </Suspense>
  );
}
