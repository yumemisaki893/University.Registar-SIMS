import { Suspense } from "react";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { getHealthRecordForStudent, getStudentHealthClearance } from "@/lib/health/actions";

async function MyHealthPageContent() {
  const actor = await requireUser();
  const me = actor.role === "STUDENT"
    ? await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } })
    : null;
  const studentId = me?.linkedStudentId ?? null;
  if (!studentId) return <p className="text-sm text-muted-foreground">No linked student record.</p>;
  const [res, clearance] = await Promise.all([
    getHealthRecordForStudent(studentId).catch(() => null),
    getStudentHealthClearance(studentId).catch(() => null),
  ]);
  const data = res?.ok ? (res.data as {
    record?: Record<string, unknown> | null;
    consultations?: Record<string, unknown>[];
    immunizations?: Record<string, unknown>[];
    referrals?: Record<string, unknown>[];
  }) : null;
  const record = data?.record ? Object.fromEntries(Object.entries(data.record).filter(([k]) => !["id", "studentId", "createdAt", "updatedAt", "isSealed"].includes(k))) : {};
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">My Health</h1>
      {clearance && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Medical clearance: {clearance.cleared ? <Badge>cleared</Badge> : <Badge variant="destructive">not cleared</Badge>}</p>
          {clearance.missingImmunizations.length > 0 && <p className="text-muted-foreground">Missing immunizations: {clearance.missingImmunizations.join(", ")}</p>}
          {clearance.lastConsultationAt && <p className="text-muted-foreground">Last consultation: {clearance.lastConsultationAt.slice(0, 10)}</p>}
        </div>
      )}
      {Object.keys(record).length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">My health profile</p>
          {Object.entries(record).filter(([, v]) => v !== null && v !== "").map(([k, v]) => (
            <p key={k}><span className="text-muted-foreground">{k.replace(/([A-Z])/g, " $1")}:</span> {String(v)}</p>
          ))}
        </div>
      )}
      <div className="rounded-md border p-3 text-sm">
        <p className="font-medium">Immunizations</p>
        {(data?.immunizations ?? []).map((im) => (
          <p key={String(im.id)}>{String(im.vaccineName)} dose {String(im.doseNumber)} — {String(im.administeredAt).slice(0, 10)}</p>
        ))}
        {(data?.immunizations ?? []).length === 0 && <p className="text-muted-foreground">None recorded — visit the clinic.</p>}
      </div>
      <div className="rounded-md border p-3 text-sm">
        <p className="font-medium">Consultations & follow-ups</p>
        {(data?.consultations ?? []).map((c) => (
          <div key={String(c.id)} className="border-b py-1 last:border-0">
            <span className="font-medium">{String(c.consultationDate).slice(0, 10)}</span> · {String(c.chiefComplaint)}
            {c.followUpAt ? <span className="text-muted-foreground"> · follow-up {String(c.followUpAt).slice(0, 10)}</span> : null}
          </div>
        ))}
        {(data?.consultations ?? []).length === 0 && <p className="text-muted-foreground">No consultations yet.</p>}
      </div>
      {(data?.referrals ?? []).length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-medium">Referrals</p>
          {(data?.referrals ?? []).map((r) => (
            <p key={String(r.id)}>{String(r.referredToFacility)} — {String(r.status)} ({String(r.urgency)})</p>
          ))}
        </div>
      )}
    </section>
  );
}

export default function MyHealthPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyHealthPageContent />
    </Suspense>
  );
}
