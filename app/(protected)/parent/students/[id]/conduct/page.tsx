import { Suspense } from "react";
import { assertParentConsent, logParentView } from "@/lib/parent/actions";
import { prisma } from "@/lib/prisma";
import { ForbiddenBoundary } from "@/components/layout/forbidden";
import { Badge } from "@/components/ui/badge";

async function ParentConductPageContent({ params }: PageProps<"/parent/students/[id]/conduct">) {
  const { id } = await params;
  const student = await prisma.student.findFirst({ where: { OR: [{ id }, { studentId: id }] }, select: { id: true, firstName: true, lastName: true } });
  if (!student) return <p className="text-sm text-destructive">Student not found.</p>;
  try {
    await assertParentConsent(student.id, "conduct");
  } catch {
    return <ForbiddenBoundary forbidden error={new Error("Consent does not include conduct (or was revoked). Conduct sharing is explicitly opt-in per institution policy.")} />;
  }
  await logParentView(student.id, "conduct");
  const incidents = await prisma.disciplinaryIncident.findMany({
    where: { studentId: student.id },
    orderBy: { occurredAt: "desc" },
    include: { cases: { include: { sanctions: { where: { status: "ACTIVE" } } } } },
  });
  return (
    <section className="space-y-3">
      <h1 className="text-xl font-semibold">Conduct — {student.lastName}, {student.firstName}</h1>
      <div className="space-y-2">
        {incidents.map((i) => (
          <div key={i.id} className="rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{i.category}</Badge>
              <Badge variant="secondary">{i.status}</Badge>
              <span className="text-muted-foreground">{i.occurredAt.toISOString().slice(0, 10)}</span>
            </div>
            <p className="mt-1 text-muted-foreground">{i.description}</p>
            {i.cases.flatMap((c) => c.sanctions).map((s) => (
              <p key={s.id} className="mt-1"><Badge variant="destructive">{s.sanctionType}</Badge> {s.description} (active)</p>
            ))}
          </div>
        ))}
        {incidents.length === 0 && <p className="text-sm text-muted-foreground">No conduct incidents on record.</p>}
      </div>
    </section>
  );
}

export default function ParentConductPage(props: Parameters<typeof ParentConductPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ParentConductPageContent {...props} />
    </Suspense>
  );
}
