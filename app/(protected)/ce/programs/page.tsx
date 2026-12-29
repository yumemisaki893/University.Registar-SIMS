import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { AccreditationForm, AccreditationRenewalButtons, CEProgramForm, DeactivateProgramButton, OfferingForm } from "@/components/continuing/forms";

async function CEProgramsPageContent() {
  await requireRole("CE_ADMINISTRATOR", "PRC_LIAISON", "BOARD_REVIEW_COORDINATOR", "ADMIN");
  const programs = await prisma.continuingEducationProgram.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      offerings: { orderBy: { startDate: "desc" }, take: 10, select: { id: true, offeringCode: true, status: true, enrolledCount: true, capacity: true } },
      cpdAccreditation: { orderBy: { expiresAt: "desc" }, take: 3 },
    },
  });
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">CE / CPD Programs</h1>
      <CEProgramForm />
      <div className="space-y-3">
        {programs.map((p) => (
          <div key={p.id} className="space-y-2 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{p.title}</span>
              <Badge variant="outline">{p.code}</Badge>
              <Badge>{p.category.replace(/_/g, " ")}</Badge>
              {!p.isActive && <Badge variant="destructive">INACTIVE</Badge>}
              {p.credentialsEnabled && <Badge variant="secondary">VC-enabled</Badge>}
            </div>
            <p className="text-muted-foreground">
              {Number(p.durationHours)}h · {Number(p.cpdUnits)} CPD units{p.prcProfession ? ` · ${p.prcProfession}` : ""} · Fee PHP {Number(p.fee).toLocaleString()} · Attendance ≥ {p.minimumAttendancePercent}%
              {p.assessmentMethod ? ` · Assessment: ${p.assessmentMethod}` : ""}
            </p>
            {p.cpdAccreditation.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center gap-2 text-xs">
                <span>PRC accreditation {a.prcAccreditationNumber} — {Number(a.prcAccreditedUnits)} units, expires {a.expiresAt.toISOString().slice(0, 10)}</span>
                <Badge variant={a.status === "ACTIVE" ? "default" : "secondary"}>{a.status.replace(/_/g, " ")}</Badge>
                <AccreditationRenewalButtons id={a.id} status={a.status} />
              </div>
            ))}
            <p className="text-xs text-muted-foreground">
              Offerings: {p.offerings.map((o) => `${o.offeringCode} [${o.status}] ${o.enrolledCount}/${o.capacity}`).join(" · ") || "none"}
            </p>
            <div className="flex flex-wrap gap-2">
              <DeactivateProgramButton id={p.id} />
            </div>
            <AccreditationForm programId={p.id} />
            <OfferingForm programId={p.id} />
          </div>
        ))}
        {programs.length === 0 && <p className="text-sm text-muted-foreground">No programs yet.</p>}
      </div>
    </section>
  );
}

export default function CEProgramsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CEProgramsPageContent />
    </Suspense>
  );
}
