import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { EnrollmentActions, FeedbackForm } from "@/components/continuing/forms";
import { resolveMyCEStudent } from "@/lib/continuing/students";

async function MyCEEnrollmentsPageContent() {
  await requireRole("STUDENT", "CE_ADMINISTRATOR", "PRC_LIAISON", "ADMIN");
  const ce = await resolveMyCEStudent().catch(() => null);
  if (!ce) return <p className="text-sm text-muted-foreground">No CE student record linked to your account.</p>;
  const enrollments = await prisma.cPEEnrollment.findMany({
    where: { ceStudentId: ce.id },
    orderBy: { enrolledAt: "desc" },
    include: { offering: { include: { program: { select: { title: true, code: true } } } }, _count: { select: { attendanceRecords: true } } },
  });
  return (
    <section className="space-y-3">
      <h1 className="text-2xl font-semibold">My CPE Enrollments</h1>
      {enrollments.map((e) => (
        <div key={e.id} className="space-y-2 rounded-md border p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{e.offering.program.title}</span>
            <Badge variant="outline">{e.enrollmentNumber}</Badge>
            <Badge variant={e.status === "COMPLETED" ? "default" : "secondary"}>{e.status.replace(/_/g, " ")}</Badge>
            <span className="text-muted-foreground">fee {e.feePaid ? "paid" : "unpaid"} · {e._count.attendanceRecords} attendance records{e.assessmentResult ? ` · ${e.assessmentResult}` : ""}</span>
            <EnrollmentActions enrollmentId={e.id} status={e.status} />
          </div>
          {(e.status === "COMPLETED" || e.status === "IN_PROGRESS") && !e.feedbackSubmitted && <FeedbackForm enrollmentId={e.id} />}
        </div>
      ))}
      {enrollments.length === 0 && <p className="text-sm text-muted-foreground">No enrollments yet — browse open offerings on your dashboard.</p>}
    </section>
  );
}

export default function MyCEEnrollmentsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyCEEnrollmentsPageContent />
    </Suspense>
  );
}
