import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { getStudentCoCurricularRecord } from "@/lib/orgs/actions";
import { JoinLeaveButtons } from "@/components/campus/forms";

async function MyOrgsPageContent() {
  const actor = await requireUser();
  const me = actor.role === "STUDENT"
    ? await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } })
    : null;
  const studentId = me?.linkedStudentId ?? null;
  if (!studentId) return <p className="text-sm text-muted-foreground">No linked student record.</p>;
  const [record, orgs] = await Promise.all([
    getStudentCoCurricularRecord(studentId).catch(() => null),
    prisma.studentOrg.findMany({ where: { status: "RECOGNIZED", isActive: true }, orderBy: { name: "asc" }, take: 50 }).catch(() => []),
  ]);
  const joinedIds = new Set((record?.memberships ?? []).map((m) => m.code));
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">My Organizations</h1>
      {record && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Co-curricular record</p>
          <p className="text-muted-foreground">Officer positions: {record.officerPositions} · Co-curricular units: {record.coCurricularUnits}</p>
          {record.memberships.map((m, i) => (
            <p key={i} className="border-b py-1 last:border-0">{m.org} ({m.code}) — {m.role}{m.position ? ` · ${m.position}` : ""} · {m.eventsAttended} event(s)</p>
          ))}
          {record.memberships.length === 0 && <p className="text-muted-foreground">Not a member of any org yet.</p>}
        </div>
      )}
      <div className="space-y-2">
        <h2 className="font-semibold">Recognized orgs</h2>
        {orgs.map((o) => (
          <div key={o.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <Link className="font-medium underline" href={`/orgs/${o.id}`}>{o.name}</Link>
            <span className="font-mono text-xs">{o.code}</span>
            <Badge variant="outline">{o.category}</Badge>
            <span className="ml-auto"><JoinLeaveButtons orgId={o.id} joined={joinedIds.has(o.code)} /></span>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function MyOrgsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyOrgsPageContent />
    </Suspense>
  );
}
