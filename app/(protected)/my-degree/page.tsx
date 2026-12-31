import { Suspense } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { computeDegreeAudit, getDegreeAuditCached } from "@/lib/degree-audit/fetch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ApplyGraduationButton } from "@/components/graduation/apply-button";

async function MyDegreeContent({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await requireUser();
  const sp = await searchParams;
  const whatIfCurriculumId = typeof sp?.curriculumId === "string" ? sp.curriculumId : undefined;

  let studentId: string | null = null;
  if (actor.role === "STUDENT") {
    const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
    studentId = me?.linkedStudentId ?? null;
  } else {
    studentId = typeof sp?.studentId === "string" ? sp.studentId : null;
  }
  if (!studentId) {
    return <p className="text-sm text-muted-foreground">No linked student record. Staff: append ?studentId=… to preview a student.</p>;
  }

  const student = await prisma.student.findUniqueOrThrow({ where: { id: studentId } });
  if (student.status === "GRADUATED" && !whatIfCurriculumId) {
    redirect("/my-alumni");
  }

  const curricula = await prisma.curriculum.findMany({
    where: { isActive: true },
    orderBy: [{ program: "asc" }, { effectiveFrom: "desc" }],
    select: { id: true, program: true, version: true },
  });

  const [audit, blockingHolds] = await Promise.all([
    whatIfCurriculumId
      ? computeDegreeAudit(studentId, whatIfCurriculumId)
      : getDegreeAuditCached(studentId),
    prisma.hold.findMany({ where: { studentId, releasedAt: null, severity: "BLOCKING" } }),
  ]);

  const activeApp = await prisma.graduationApplication.findFirst({
    where: { studentId, status: { notIn: ["WITHDRAWN", "REJECTED", "GRADUATED"] } },
    orderBy: { appliedAt: "desc" },
  });
  const activeTerm = await prisma.term.findFirst({ where: { active: true }, select: { id: true, code: true } });
  const canApply = audit.status === "READY_FOR_GRADUATION" && !activeApp && activeTerm && !whatIfCurriculumId;

  const stateBadge = (state: string) =>
    state === "SATISFIED" ? <Badge><Check aria-hidden /> satisfied</Badge> : state === "PARTIAL" ? <Badge variant="secondary">partial</Badge> : <Badge variant="destructive">unmet</Badge>;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Degree Progress — {student.program}</h1>
        <Badge>{audit.status.replace(/_/g, " ")}</Badge>
        <form method="get" className="ml-auto inline-flex items-center gap-2">
          <label className="text-sm">What-if curriculum
            <select name="curriculumId" defaultValue={whatIfCurriculumId ?? ""} className="ml-1 h-9 rounded-md border border-input bg-transparent px-2 text-sm">
              <option value="">My curriculum ({audit.curriculumId.slice(0, 6)}…)</option>
              {curricula.map((c) => <option key={c.id} value={c.id}>{c.program} · {c.version}</option>)}
            </select>
          </label>
          <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Preview</button>
        </form>
      </div>

      {blockingHolds.length > 0 && (
        <div role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm">
          <span className="font-medium">Active blocking hold(s):</span>{" "}
          {blockingHolds.map((h) => `${h.type} — ${h.reason}`).join("; ")}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-md border p-3"><p className="text-sm text-muted-foreground">Units complete</p><p className="text-xl font-semibold">{audit.unitsCompleted}</p></div>
        <div className="rounded-md border p-3"><p className="text-sm text-muted-foreground">Units remaining</p><p className="text-xl font-semibold">{audit.unitsRemaining}</p></div>
        <div className="rounded-md border p-3"><p className="text-sm text-muted-foreground">GWA</p><p className="text-xl font-semibold">{audit.gwa ? audit.gwa.toFixed(2) : "—"}</p></div>
        <div className="rounded-md border p-3"><p className="text-sm text-muted-foreground">Residency</p><p className="text-lg font-semibold">{audit.residencyMet ? "Met" : `${audit.residencyUnitsCompleted} units`}</p></div>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={audit.unitsCompleted} aria-valuemin={0} aria-valuemax={audit.unitsCompleted + audit.unitsRemaining}>
        <div className="h-full bg-primary" style={{ width: `${Math.min(100, (audit.unitsCompleted / Math.max(1, audit.unitsCompleted + audit.unitsRemaining)) * 100)}%` }} />
      </div>

      {whatIfCurriculumId && <p className="text-sm text-muted-foreground">What-if preview — not persisted.</p>}
      {activeApp && <p className="text-sm">Application on file: <Badge>{activeApp.status}</Badge> — track it with the Registrar.</p>}

      <div className="space-y-3">
        {["GENERAL_EDUCATION", "MAJOR", "ELECTIVE", "PE", "NSTP", "INTERNSHIP", "THESIS"].map((cat) => {
          const rows = audit.requirementStates.filter((r) => r.category === cat);
          if (rows.length === 0) return null;
          return (
            <div key={cat} className="rounded-md border p-3">
              <h2 className="font-semibold">{cat.replace(/_/g, " ")}</h2>
              <ul className="mt-1 space-y-1 text-sm">
                {rows.map((r) => (
                  <li key={r.requirementId} className="flex flex-wrap items-center gap-2">
                    {stateBadge(r.state)}
                    <span className="font-medium">{r.description}</span>
                    <span className="text-muted-foreground">{r.detail}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      {audit.remaining.length > 0 && (
        <details className="rounded-md border p-3 text-sm">
          <summary className="cursor-pointer font-medium">View remaining ({audit.remaining.length})</summary>
          <ul className="mt-1 list-disc pl-5 text-muted-foreground">
            {audit.remaining.map((r, i) => <li key={i}>{r.category}: {r.description}</li>)}
          </ul>
        </details>
      )}

      {canApply && activeTerm && (
        <ApplyGraduationButton termId={activeTerm.id} curriculumId={audit.curriculumId} />
      )}
      {audit.status === "READY_FOR_GRADUATION" && !activeTerm && (
        <p className="text-sm text-muted-foreground">No active term — applications open when a term is activated.</p>
      )}
      <div className="flex gap-2 text-sm">
        <Link className="underline" href={`/students/${studentId}?tab=enrollment`}>Enrollment history</Link>
        <Link className="underline" href="/my-documents">My documents</Link>
      </div>
      {!whatIfCurriculumId && <RefreshAuditButton studentId={studentId} />}
    </section>
  );
}

export default function MyDegreePage({ searchParams }: PageProps<"/my-degree">) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyDegreeContent searchParams={searchParams} />
    </Suspense>
  );
}

function RefreshAuditButton({ studentId }: { studentId: string }) {
  return (
    <form action={async () => { "use server"; const { computeDegreeAudit } = await import("@/lib/degree-audit/fetch"); await computeDegreeAudit(studentId); }}>
      <Button type="submit" variant="outline" size="sm">Recompute audit</Button>
    </form>
  );
}
