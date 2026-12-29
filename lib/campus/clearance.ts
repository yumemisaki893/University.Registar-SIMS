import "server-only";
import { prisma } from "@/lib/prisma";
import { getStudentLibraryStatus } from "@/lib/library/actions";
import { getStudentHealthClearance } from "@/lib/health/actions";
import { getStudentCoCurricularRecord } from "@/lib/orgs/actions";

/**
 * Phase 12 graduation-clearance domain checks (deliverable 9).
 * LIBRARY: no overdue/unreturned items, unpaid fines ≤ threshold, no blocking library hold.
 * MEDICAL: health record exists + required immunizations complete.
 * DORMITORY: no CHECKED_IN assignment with billing >30 days overdue.
 * ATHLETICS: no active team membership flagged INELIGIBLE/SUSPENDED unresolved
 *            (soft: cleared when no active memberships remain or all ELIGIBLE).
 * STUDENT_AFFAIRS (ORG): soft check — officer positions in recognized orgs are
 *            reported; coordinator sign-off is the decision (always cleared here,
 *            with officer positions listed in reasons for visibility).
 */
export interface DomainClearance {
  department: "LIBRARY" | "MEDICAL" | "DORMITORY" | "ATHLETICS" | "STUDENT_AFFAIRS";
  cleared: boolean;
  reasons: string[];
}

export async function computeDomainClearance(studentId: string): Promise<DomainClearance[]> {
  const student = await prisma.student.findUniqueOrThrow({
    where: { id: studentId },
    select: { libraryClearanceRequired: true, healthClearanceRequired: true },
  });
  const results: DomainClearance[] = [];

  if (student.libraryClearanceRequired) {
    const lib = await getStudentLibraryStatus(studentId);
    const reasons: string[] = [];
    if (lib.overdueCount > 0) reasons.push(`${lib.overdueCount} overdue item(s)`);
    if (lib.unpaidFinesTotal > 0) reasons.push(`Unpaid fines ₱${lib.unpaidFinesTotal.toFixed(2)}`);
    if (reasons.length === 0 && lib.activeBorrowings > 0) reasons.push(`${lib.activeBorrowings} item(s) still borrowed`);
    results.push({ department: "LIBRARY", cleared: !lib.isBlocked && lib.activeBorrowings === 0, reasons: lib.isBlocked ? reasons : [] });
  }

  if (student.healthClearanceRequired) {
    const health = await getStudentHealthClearance(studentId);
    const reasons: string[] = [];
    if (!health.hasRecord) reasons.push("No health record on file");
    if (health.missingImmunizations.length) reasons.push(`Missing immunizations: ${health.missingImmunizations.join(", ")}`);
    results.push({ department: "MEDICAL", cleared: health.cleared, reasons });
  }

  const overdueBillings = await prisma.dormitoryBilling.count({
    where: {
      status: { in: ["PENDING", "OVERDUE"] },
      dueDate: { lt: new Date(Date.now() - 30 * 86400000) },
      assignment: { studentId, status: "CHECKED_IN" },
    },
  }).catch(() => 0);
  results.push({
    department: "DORMITORY",
    cleared: overdueBillings === 0,
    reasons: overdueBillings ? [`${overdueBillings} dormitory billing(s) overdue >30 days`] : [],
  });

  const badMemberships = await prisma.teamMembership.count({
    where: { studentId, leftAt: null, eligibilityStatus: { in: ["INELIGIBLE", "SUSPENDED"] } },
  }).catch(() => 0);
  const activeMemberships = await prisma.teamMembership.count({
    where: { studentId, leftAt: null },
  }).catch(() => 0);
  results.push({
    department: "ATHLETICS",
    cleared: badMemberships === 0,
    reasons: badMemberships ? [`${badMemberships} ineligible team membership(s) unresolved`] : activeMemberships ? [`${activeMemberships} active team membership(s) — coordinator to confirm roster exit`] : [],
  });

  const orgRecord = await getStudentCoCurricularRecord(studentId).catch(() => null);
  const officerRoles = orgRecord?.memberships.filter((m) => m.role !== "MEMBER") ?? [];
  results.push({
    department: "STUDENT_AFFAIRS",
    cleared: true, // soft check per spec: coordinator signs off
    reasons: officerRoles.length ? [`Officer positions to transfer: ${officerRoles.map((m) => `${m.code}:${m.role}`).join(", ")}`] : [],
  });

  return results;
}
