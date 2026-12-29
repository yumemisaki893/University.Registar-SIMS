import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { getStudentAttendance } from "@/lib/attendance/actions";
import { Badge } from "@/components/ui/badge";

async function MyAttendancePageContent() {
  const actor = await requireUser();
  let studentId: string | null = null;
  if (actor.role === "STUDENT") {
    const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
    studentId = me?.linkedStudentId ?? null;
  } else if (actor.role === "PARENT") {
    return <p className="text-sm text-muted-foreground">Parents: use <Link className="underline" href="/parent">Parent Portal</Link> (consent-gated).</p>;
  }
  if (!studentId) return <p className="text-sm text-muted-foreground">No linked student record.</p>;
  const res = await getStudentAttendance(studentId);
  const rows = res.ok ? (res.data as Record<string, unknown>[]) : [];

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">My Attendance</h1>
      <div className="space-y-3">
        {rows.map((r, i) => (
          <div key={i} className="rounded-md border p-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium">{String(r.subjectCode)} · {String(r.termCode)}</span>
              <span className="text-muted-foreground">{String(r.present)} present · {String(r.late)} late · {String(r.absent)} absent · {String(r.excused)} excused</span>
              <span className="ml-auto">
                {r.compliant === null ? <Badge variant="outline">no minimum</Badge> : r.compliant ? <Badge>compliant ({String(r.percent)}%)</Badge> : <Badge variant="destructive">below {String(r.minimumPercent)}%</Badge>}
              </span>
            </div>
            <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
              {(r.sessions as { date: string; status: string }[] | undefined)?.slice(-10).map((s, j) => (
                <li key={j}>{s.date} — {s.status}</li>
              ))}
            </ul>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No attendance recorded yet.</p>}
      </div>
    </section>
  );
}

export default function MyAttendancePage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyAttendancePageContent />
    </Suspense>
  );
}
