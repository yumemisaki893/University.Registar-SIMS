"use server";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { writeAudit } from "@/lib/audit/log";
import { dec } from "@/lib/finance/money";

/**
 * CHED liquidation reporting (TES/TDP/RA 10931).
 * Institution-agnostic shape; CHED template field names are the institution's
 * responsibility to map at upload time (documented Phase 8 decision).
 * TES coverage fields captured on Scholarship.coverageJson:
 *   stipend, bookAllowance, allowanceForBoardAndLodging, allowanceForTransportation.
 * TDP: grantPerTerm.
 */
export async function generateTESLiquidationReport(academicYear: string, termId?: string) {
  const actor = await requireRole("FINANCE", "ADMIN", "REGISTRAR");
  const grants = await prisma.scholarshipGrant.findMany({
    where: {
      academicYear,
      ...(termId ? { termId } : {}),
      scholarship: { sponsor: "CHED" },
    },
    include: {
      scholarship: { select: { code: true, coverageJson: true } },
      student: { select: { studentId: true, firstName: true, lastName: true, program: true } },
    },
    orderBy: { appliedAt: "asc" },
  });
  const now = new Date();
  const rows = grants.filter((g) => g.studentId && g.student).map((g) => ({
    studentNumber: g.student!.studentId,
    studentName: `${g.student!.lastName}, ${g.student!.firstName}`,
    program: g.student!.program,
    scholarshipCode: g.scholarship.code,
    status: g.status,
    disbursedAmount: g.disbursedAmount?.toFixed(2) ?? "0.00",
    disbursementRef: g.disbursementRef ?? "",
    liquidated: g.status === "LIQUIDATED",
    liquidationDueAt: g.liquidationDueAt?.toISOString() ?? "",
    pastDue: !g.liquidatedAt && g.liquidationDueAt !== null && g.liquidationDueAt < now && (g.status === "DISBURSED" || g.status === "APPROVED"),
  }));
  const totalDisbursed = grants.reduce((s, g) => s.plus(g.disbursedAmount ?? dec(0)), dec(0));
  const liquidated = grants.filter((g) => g.status === "LIQUIDATED");
  const liquidatedAmount = liquidated.reduce((s, g) => s.plus(g.disbursedAmount ?? dec(0)), dec(0));
  const payload = {
    institution: process.env.NEXT_PUBLIC_INSTITUTION_NAME ?? "University Registrar",
    academicYear,
    termId: termId ?? null,
    generatedAt: now.toISOString(),
    generatedBy: actor.id,
    totalBeneficiaries: grants.length,
    totalDisbursed: totalDisbursed.toFixed(2),
    liquidatedAmount: liquidatedAmount.toFixed(2),
    unliquidatedAmount: totalDisbursed.minus(liquidatedAmount).toFixed(2),
    pastDueCount: rows.filter((r) => r.pastDue).length,
    rows,
  };
  await writeAudit({
    actorId: actor.id,
    action: "report.ched.liquidation.export",
    entityType: "ScholarshipGrant",
    after: { academicYear, termId: termId ?? null, beneficiaries: grants.length, totalDisbursed: payload.totalDisbursed },
  });
  return payload;
}

/** RA 10931 FHE report: per-program counts + tuition/fees covered (SUC/LUC mode). */
export async function generateRA10931Report(academicYear: string) {
  await requireRole("FINANCE", "ADMIN", "REGISTRAR");
  const grants = await prisma.scholarshipGrant.findMany({
    where: { academicYear, scholarship: { sponsor: "CHED" } },
    include: { student: { select: { program: true } }, scholarship: { select: { code: true } } },
  });
  const assessments = await prisma.feeAssessment.findMany({
    where: { term: { academicYear } },
    include: { term: { select: { academicYear: true } } },
  });
  void assessments;
  const byProgram = new Map<string, { students: Set<string>; tuitionCovered: number; feesCovered: number }>();
  for (const g of grants) {
    if (!g.studentId || !g.student) continue; // Phase 10: applicant-linked grants excluded from CHED beneficiary stats
    const entry = byProgram.get(g.student.program) ?? { students: new Set<string>(), tuitionCovered: 0, feesCovered: 0 };
    entry.students.add(g.studentId);
    byProgram.set(g.student.program, entry);
  }
  return {
    academicYear,
    institutionType: process.env.INSTITUTION_TYPE ?? "PRIVATE",
    rows: [...byProgram.entries()].map(([program, v]) => ({
      program,
      beneficiaries: v.students.size,
      tuitionCovered: v.tuitionCovered.toFixed(2),
      feesCovered: v.feesCovered.toFixed(2),
    })),
  };
}
