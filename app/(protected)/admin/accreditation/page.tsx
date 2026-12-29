import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { BodyStandardForms, CreateCycleForm } from "@/components/qa/forms";
import { getProgramsForChair } from "@/lib/qa/assignments";

async function AccreditationListPageContent() {
  const user = await requireRole("ADMIN", "QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "REGISTRAR");
  const isQA = user.role === "ADMIN" || user.role === "QUALITY_ASSURANCE_OFFICER";
  const faculty = await prisma.faculty.findFirst({ where: { userId: user.id }, select: { id: true } }).catch(() => null);
  const chairPrograms = user.role === "PROGRAM_CHAIR" && faculty ? await getProgramsForChair(faculty.id) : null;

  const [bodies, cycles, officers] = await Promise.all([
    prisma.accreditationBody.findMany({ orderBy: { code: "asc" }, include: { _count: { select: { standards: true, cycles: true } } } }).catch(() => []),
    prisma.accreditationCycle.findMany({
      where: chairPrograms ? { program: { in: chairPrograms } } : {},
      orderBy: { visitAt: "asc" },
      include: { body: { select: { code: true } }, _count: { select: { requirements: true } } },
      take: 50,
    }).catch(() => []),
    prisma.user.findMany({
      where: { role: { in: ["QUALITY_ASSURANCE_OFFICER", "ADMIN"] } },
      select: { id: true, name: true, email: true },
    }).catch(() => []),
  ]);

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Accreditation</h1>

      <div className="grid gap-2 sm:grid-cols-3">
        {bodies.map((b) => (
          <div key={b.id} className="rounded-md border p-3 text-sm">
            <p className="font-mono font-medium">{b.code}</p>
            <p>{b.name}</p>
            <p className="text-muted-foreground">{b.level} · {b._count.standards} standards · {b._count.cycles} cycles</p>
          </div>
        ))}
      </div>

      {isQA && (
        <>
          <BodyStandardForms bodies={bodies.map((b) => ({ id: b.id, code: b.code }))} />
          <CreateCycleForm
            bodies={bodies.map((b) => ({ id: b.id, code: b.code, level: b.level }))}
            officers={officers.map((o) => ({ id: o.id, name: o.name ?? o.email }))}
          />
        </>
      )}

      <div className="space-y-2">
        <h2 className="font-semibold">Cycles</h2>
        {cycles.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <Link className="font-medium underline" href={`/admin/accreditation/${c.id}`}>{c.cycleLabel}</Link>
            <Badge>{c.status.replace(/_/g, " ")}</Badge>
            <Badge variant="outline">{c.body.code}</Badge>
            <span className="text-muted-foreground">
              {c.program ?? "Institutional"} · {c._count.requirements} requirements
              {c.visitAt ? ` · visit ${c.visitAt.toISOString().slice(0, 10)}` : ""}
              {c.targetSubmissionAt ? ` · submit by ${c.targetSubmissionAt.toISOString().slice(0, 10)}` : ""}
            </span>
          </div>
        ))}
        {cycles.length === 0 && <p className="text-sm text-muted-foreground">No cycles in your scope.</p>}
      </div>
    </section>
  );
}

export default function AccreditationListPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AccreditationListPageContent />
    </Suspense>
  );
}
