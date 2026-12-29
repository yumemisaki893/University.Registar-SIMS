import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { RecordAssessmentForm } from "@/components/continuing/forms";

async function EteeapAssessmentsPageContent() {
  const actor = await requireRole("FACULTY", "CE_ADMINISTRATOR", "ADMIN");
  const faculty = actor.role === "FACULTY"
    ? await prisma.faculty.findFirst({ where: { userId: actor.id }, select: { id: true } }).catch(() => null)
    : null;
  const assessments = await prisma.eTEEAPAssessment.findMany({
    where: { result: "PENDING", ...(faculty ? { assessorId: faculty.id } : {}) },
    orderBy: { assessmentDate: "asc" },
    take: 100,
    include: { application: { select: { id: true, applicantName: true, applicationNumber: true, targetProgram: true } } },
  });
  return (
    <section className="space-y-3">
      <h1 className="text-2xl font-semibold">My Pending ETEEAP Assessments</h1>
      {assessments.map((a) => (
        <div key={a.id} className="space-y-2 rounded-md border p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{a.assessmentType.replace(/_/g, " ")}</span>
            <Badge variant="secondary">PENDING</Badge>
            <span className="text-muted-foreground">{a.assessmentDate.toISOString().slice(0, 16).replace("T", " ")} · {a.mode}</span>
            <Link className="underline" href={`/eteeap/applications/${a.application.id}?tab=Assessments`}>{a.application.applicantName} ({a.application.applicationNumber})</Link>
          </div>
          <RecordAssessmentForm assessmentId={a.id} />
        </div>
      ))}
      {assessments.length === 0 && <p className="text-sm text-muted-foreground">No pending assessments assigned to you.</p>}
    </section>
  );
}

export default function EteeapAssessmentsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <EteeapAssessmentsPageContent />
    </Suspense>
  );
}
