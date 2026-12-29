import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { InstallPrompt } from "@/components/pwa/install-prompt";
import { formatCurrency } from "@/lib/finance/money";

async function MyHubPageContent() {
  const actor = await requireUser();
  const me = actor.role === "STUDENT"
    ? await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } })
    : null;
  const studentId = me?.linkedStudentId ?? null;
  if (!studentId) {
    return (
      <section className="space-y-3">
        <h1 className="text-xl font-semibold">My Portal</h1>
        <p className="text-sm text-muted-foreground">This mobile hub is for linked student accounts. Staff: use the sidebar modules.</p>
        <InstallPrompt />
      </section>
    );
  }
  const now = new Date();
  const [student, enrollments, assessments, notifications, evalPeriod] = await Promise.all([
    prisma.student.findUniqueOrThrow({ where: { id: studentId } }),
    prisma.enrollment.findMany({
      where: { studentId, softDeleted: false, status: { in: ["ENROLLED", "COMPLETED"] } },
      orderBy: { enrolledAt: "desc" },
      take: 10,
      include: { section: { include: { subject: true } }, term: true },
    }),
    prisma.feeAssessment.findMany({ where: { studentId, balance: { gt: 0 } }, orderBy: { createdAt: "asc" }, include: { installments: { where: { status: { in: ["PENDING", "PARTIALLY_PAID"] } }, orderBy: { dueDate: "asc" }, take: 1 } } }),
    prisma.notification.findMany({ where: { recipientId: actor.id }, orderBy: { createdAt: "desc" }, take: 5 }),
    prisma.facultyEvaluationPeriod.findFirst({ where: { isActive: true, opensAt: { lte: now }, closesAt: { gte: now } } }),
  ]);
  const graded = enrollments.filter((e) => e.gradeApproved && e.grade);
  const nextDue = assessments.flatMap((a) => a.installments).sort((x, y) => (x.dueDate < y.dueDate ? -1 : 1))[0];

  return (
    <section className="mx-auto max-w-2xl space-y-4 px-1">
      <InstallPrompt />
      <h1 className="text-xl font-semibold">Kumusta, {student.firstName}!</h1>
      <p className="text-sm text-muted-foreground">{student.program} · Year {student.yearLevel} · <Badge>{student.status}</Badge></p>

      <div className="grid gap-2">
        <Link className="rounded-md border p-3 text-sm hover:bg-accent" href="/my-degree">Degree progress →</Link>
        <Link className="rounded-md border p-3 text-sm hover:bg-accent" href="/enroll">Enroll</Link>
        <Link className="rounded-md border p-3 text-sm hover:bg-accent" href="/my-finances">
          Finances{assessments.length > 0 ? ` — balance ${formatCurrency(assessments.reduce((s, a) => s + Number(a.balance.toFixed(2)), 0).toFixed(2))}` : ""}
          {nextDue ? ` · next due ${nextDue.dueDate.toISOString().slice(0, 10)}` : ""}
        </Link>
        <Link className="rounded-md border p-3 text-sm hover:bg-accent" href="/my-attendance">Attendance</Link>
        <Link className="rounded-md border p-3 text-sm hover:bg-accent" href="/my-documents">My documents</Link>
        {evalPeriod && <Link className="rounded-md border p-3 text-sm hover:bg-accent" href="/my-evaluations">Evaluate your teachers (open now) →</Link>}
      </div>

      <div className="rounded-md border p-3">
        <h2 className="font-semibold">Current enrollments</h2>
        <ul className="mt-1 space-y-1 text-sm">
          {enrollments.slice(0, 5).map((e) => (
            <li key={e.id} className="flex justify-between"><span>{e.section.subject.code} {e.section.sectionCode}</span><span className="text-muted-foreground">{e.gradeApproved && e.grade ? e.grade : e.status}</span></li>
          ))}
          {enrollments.length === 0 && <li className="text-muted-foreground">None.</li>}
        </ul>
      </div>

      <div className="rounded-md border p-3">
        <h2 className="font-semibold">Recent grades</h2>
        <ul className="mt-1 space-y-1 text-sm">
          {graded.slice(0, 5).map((e) => (
            <li key={e.id} className="flex justify-between"><span>{e.section.subject.code}</span><span className="font-medium">{e.grade}</span></li>
          ))}
          {graded.length === 0 && <li className="text-muted-foreground">No approved grades yet.</li>}
        </ul>
      </div>

      <div className="rounded-md border p-3">
        <h2 className="font-semibold">Notifications</h2>
        <ul className="mt-1 space-y-1 text-sm">
          {notifications.map((n) => (
            <li key={n.id}>{n.title} <span className="text-muted-foreground">· {n.body}</span></li>
          ))}
          {notifications.length === 0 && <li className="text-muted-foreground">None.</li>}
        </ul>
      </div>
    </section>
  );
}

export default function MyHubPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyHubPageContent />
    </Suspense>
  );
}
