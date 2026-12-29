import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";

async function CEDashboardPageContent() {
  await requireRole("CE_ADMINISTRATOR", "PRC_LIAISON", "BOARD_REVIEW_COORDINATOR", "ADMIN");
  const [students, programs, openOfferings, pendingAttendance, accreditationExpiring, pendingVerification, eteeapPending] = await Promise.all([
    prisma.continuingEducationStudent.count().catch(() => 0),
    prisma.continuingEducationProgram.count({ where: { isActive: true } }).catch(() => 0),
    prisma.cPEOffering.count({ where: { status: "OPEN" } }).catch(() => 0),
    prisma.cPEEnrollment.count({ where: { status: { in: ["ENROLLED", "IN_PROGRESS"] } } }).catch(() => 0),
    // eslint-disable-next-line react-hooks/purity -- server component snapshot of now
    prisma.cPDAccreditationRecord.count({ where: { status: "ACTIVE", expiresAt: { lte: new Date(Date.now() + 90 * 86400000) } } }).catch(() => 0),
    prisma.cPDRecord.count({ where: { verified: false } }).catch(() => 0),
    prisma.eTEEAPApplication.count({ where: { status: { in: ["APPLICATION", "DOCUMENT_REVIEW", "ASSESSMENT_SCHEDULED", "DECISION_PENDING", "PANEL_DELIBERATION"] } } }).catch(() => 0),
  ]);
  const cards: Array<[string, number, string]> = [
    ["CE students", students, "/ce/students"],
    ["Active programs", programs, "/ce/programs"],
    ["Open offerings", openOfferings, "/ce/offerings"],
    ["Active CPE enrollments", pendingAttendance, "/ce/offerings"],
    ["Accreditations expiring ≤90d", accreditationExpiring, "/ce/programs"],
    ["CPD records awaiting verification", pendingVerification, "/ce/reports"],
    ["ETEEAP in progress", eteeapPending, "/eteeap/applications"],
  ];
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Continuing Education</h1>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(([label, value, href]) => (
          <Link key={label} href={href}>
            <div className="rounded-md border p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="text-3xl font-semibold">{value}</p></div>
          </Link>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        Reports: <Link className="underline" href="/ce/reports">CE reports</Link> · Licensure: <Link className="underline" href="/ce/licensure">/ce/licensure</Link> · ETEEAP: <Link className="underline" href="/eteeap/dashboard">/eteeap/dashboard</Link>
      </p>
    </section>
  );
}

export default function CEDashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CEDashboardPageContent />
    </Suspense>
  );
}
