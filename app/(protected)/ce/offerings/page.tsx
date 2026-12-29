import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import {
  AssessmentScoreForm, AttendanceForm, EnrollmentActions, OfferingButtons,
} from "@/components/continuing/forms";

async function CEOfferingsPageContent() {
  await requireRole("CE_ADMINISTRATOR", "PRC_LIAISON", "ADMIN");
  const offerings = await prisma.cPEOffering.findMany({
    orderBy: { startDate: "desc" },
    take: 50,
    include: {
      program: { select: { title: true, code: true, cpdUnits: true } },
      enrollments: {
        orderBy: { enrolledAt: "asc" },
        take: 100,
        include: { ceStudent: { select: { firstName: true, lastName: true, ceStudentNumber: true } }, _count: { select: { attendanceRecords: true } } },
      },
    },
  });
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">CPE Offerings & Enrollments</h1>
      <div className="space-y-4">
        {offerings.map((o) => (
          <div key={o.id} className="space-y-3 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{o.program.title}</span>
              <Badge variant="outline">{o.offeringCode}</Badge>
              <Badge>{o.status.replace(/_/g, " ")}</Badge>
              <span className="text-muted-foreground">{o.enrolledCount}/{o.capacity} enrolled · {o.startDate.toISOString().slice(0, 10)} – {o.endDate.toISOString().slice(0, 10)}{o.freeOffering ? " · FREE" : ` · PHP (see program fee)`}</span>
              <OfferingButtons offeringId={o.id} status={o.status} />
            </div>
            <AttendanceForm offeringId={o.id} />
            <div className="space-y-2">
              {o.enrollments.map((e) => (
                <div key={e.id} className="space-y-2 rounded border p-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>{e.ceStudent.lastName}, {e.ceStudent.firstName}</span>
                    <Badge variant="outline">{e.ceStudent.ceStudentNumber}</Badge>
                    <Badge variant={e.status === "COMPLETED" ? "default" : "secondary"}>{e.status.replace(/_/g, " ")}</Badge>
                    <span className="text-muted-foreground">
                      {e.enrollmentNumber} · fee {e.feePaid ? "paid" : "unpaid"} · {e._count.attendanceRecords} attendance records
                      {e.assessmentResult ? ` · assessment ${e.assessmentResult}${e.assessmentScore !== null ? ` (${e.assessmentScore})` : ""}` : ""}
                      {e.certificateId ? " · certificate issued" : ""}
                    </span>
                    <EnrollmentActions enrollmentId={e.id} status={e.status} />
                  </div>
                  <div className="flex flex-wrap items-end gap-3">
                    <AttendanceForm enrollmentId={e.id} />
                    <AssessmentScoreForm enrollmentId={e.id} />
                  </div>
                </div>
              ))}
              {o.enrollments.length === 0 && <p className="text-xs text-muted-foreground">No enrollments yet.</p>}
            </div>
          </div>
        ))}
        {offerings.length === 0 && <p className="text-sm text-muted-foreground">No offerings yet — create one from the programs page.</p>}
      </div>
    </section>
  );
}

export default function CEOfferingsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CEOfferingsPageContent />
    </Suspense>
  );
}
