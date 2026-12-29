import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ForbiddenBoundary } from "@/components/layout/forbidden";
import { getHealthRecordForStudent } from "@/lib/health/actions";
import { ConsultationForm, HealthRecordForm, ImmunizationForm, ReferralForm, ReferralOutcomeButton, SealControls } from "@/components/campus/forms";
import { assertHealthAccess } from "@/lib/health/access";

async function HealthStudentPageContent({ params }: PageProps<"/health/students/[studentId]">) {
  const actor = await requireRole("HEALTH_OFFICER", "ADMIN");
  const { studentId } = await params;
  const student = await prisma.student.findFirst({
    where: { OR: [{ id: studentId }, { studentId }] },
    select: { id: true, studentId: true, firstName: true, lastName: true },
  });
  if (!student) return <p className="text-sm text-destructive">Student not found.</p>;
  try {
    await assertHealthAccess(actor, student.id);
  } catch (err) {
    return <ForbiddenBoundary forbidden error={err instanceof Error ? err : new Error("Forbidden")} />;
  }
  const record = await prisma.healthRecord.findUnique({ where: { studentId: student.id } }).catch(() => null);
  if (record?.isSealed) {
    return (
      <section className="space-y-3">
        <h1 className="text-xl font-semibold">{student.lastName}, {student.firstName} — record sealed</h1>
        <p className="text-sm text-muted-foreground">This health record is sealed ({record.sealedReason ?? "compliance"}). Access requires dual-confirmation unseal.</p>
        <SealControls studentId={student.id} isSealed />
      </section>
    );
  }
  const res = await getHealthRecordForStudent(student.id).catch(() => null);
  const data = res?.ok ? (res.data as { consultations?: Record<string, unknown>[]; immunizations?: Record<string, unknown>[]; referrals?: Record<string, unknown>[] }) : null;
  const recordPlain = record
    ? JSON.parse(JSON.stringify(record)) as Record<string, string | null>
    : {};
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{student.lastName}, {student.firstName}</h1>
        <span className="font-mono text-sm">{student.studentId}</span>
        <Badge variant="outline">confidential</Badge>
        <span className="ml-auto"><SealControls studentId={student.id} isSealed={false} /></span>
      </div>
      <HealthRecordForm studentId={student.id} record={recordPlain} />
      <ConsultationForm studentId={student.id} />
      <div className="space-y-2">
        <h2 className="font-semibold">Consultation history</h2>
        {(data?.consultations ?? []).map((c) => (
          <div key={String(c.id)} className="rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{String(c.consultationDate).slice(0, 10)}</span>
              <Badge variant="outline">{String(c.consultationType)}</Badge>
              <Badge variant="secondary">{String(c.status)}</Badge>
              {Boolean(c.confidential) && <Badge>confidential</Badge>}
            </div>
            <p className="mt-1"><span className="text-muted-foreground">Complaint:</span> {String(c.chiefComplaint)}</p>
            {c.diagnosis ? <p><span className="text-muted-foreground">Diagnosis:</span> {String(c.diagnosis)}</p> : null}
            {c.treatment ? <p><span className="text-muted-foreground">Treatment:</span> {String(c.treatment)}</p> : null}
          </div>
        ))}
        {(data?.consultations ?? []).length === 0 && <p className="text-sm text-muted-foreground">No consultations.</p>}
      </div>
      <ImmunizationForm studentId={student.id} />
      <div className="rounded-md border p-3 text-sm">
        <p className="font-medium">Immunizations</p>
        {(data?.immunizations ?? []).map((im) => (
          <p key={String(im.id)}>{String(im.vaccineName)} dose {String(im.doseNumber)} — {String(im.administeredAt).slice(0, 10)}{im.nextDoseDueAt ? ` · next due ${String(im.nextDoseDueAt).slice(0, 10)}` : ""}</p>
        ))}
        {(data?.immunizations ?? []).length === 0 && <p className="text-muted-foreground">None recorded.</p>}
      </div>
      <ReferralForm studentId={student.id} />
      <div className="rounded-md border p-3 text-sm">
        <p className="font-medium">Referrals</p>
        {(data?.referrals ?? []).map((r) => (
          <div key={String(r.id)} className="flex flex-wrap items-center gap-2 border-b py-1 last:border-0">
            <span>{String(r.referredToFacility)}</span>
            <Badge variant={r.status === "COMPLETED" ? "default" : "secondary"}>{String(r.status)} · {String(r.urgency)}</Badge>
            <span className="text-muted-foreground">{String(r.reason)}</span>
            {r.status === "PENDING" && <span className="ml-auto"><ReferralOutcomeButton referralId={String(r.id)} /></span>}
          </div>
        ))}
        {(data?.referrals ?? []).length === 0 && <p className="text-muted-foreground">No referrals.</p>}
      </div>
    </section>
  );
}

export default function HealthStudentPage(props: Parameters<typeof HealthStudentPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <HealthStudentPageContent {...props} />
    </Suspense>
  );
}
