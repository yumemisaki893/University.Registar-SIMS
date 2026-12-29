/**
 * Offline attrition-model training (run manually when drift warrants refit).
 * Fits logistic-regression coefficients to historical labeled outcomes:
 * label = 1 if the student did NOT graduate within expected window
 * (approximated by status != GRADUATED for old cohorts).
 * Output: prints coefficients JSON to paste into
 * lib/analytics/models/attrition-risk.ts DEFAULT_COEFFICIENTS.
 * Run: npx tsx scripts/train-models.ts
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { trainLogisticRegression, type AttritionFeatures } from "../lib/analytics/models/attrition-risk";

async function main() {
  const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "";
  const prisma = new PrismaClient({ adapter: new PrismaPg(url) });
  const students = await prisma.student.findMany({
    where: { softDeleted: false },
    select: { id: true, status: true },
    take: 5000,
  });
  const samples: { features: AttritionFeatures; label: 0 | 1 }[] = [];
  for (const s of students) {
    const attendance = await prisma.attendanceRecord.findMany({ where: { studentId: s.id }, select: { status: true }, take: 2000 }).catch(() => []);
    const present = attendance.filter((a) => a.status === "PRESENT" || a.status === "LATE" || a.status === "EXCUSED").length;
    const audits = await prisma.degreeAudit.findMany({ where: { studentId: s.id }, orderBy: { computedAt: "desc" }, take: 2, select: { gwa: true } }).catch(() => []);
    const enrollments = await prisma.enrollment.findMany({
      where: { studentId: s.id, softDeleted: false, status: "ENROLLED" },
      include: { section: { include: { subject: true } } },
    }).catch(() => []);
    const holds = await prisma.hold.count({ where: { studentId: s.id, releasedAt: null } }).catch(() => 0);
    const warnings = await prisma.earlyWarningAlert.count({ where: { studentId: s.id, resolvedAt: null } }).catch(() => 0);
    samples.push({
      label: s.status === "GRADUATED" ? 0 : 1,
      features: {
        attendanceRate: attendance.length ? present / attendance.length : 1,
        gradeTrendDelta: audits.length >= 2 ? audits[0].gwa - audits[1].gwa : 0,
        unitLoad: enrollments.reduce((sum, e) => sum + e.section.subject.units, 0),
        financialHoldCount: holds,
        earlyWarningCount: warnings,
        loginFrequency14d: 6,
        lmsActivity14d: 12,
      },
    });
  }
  const coef = trainLogisticRegression(samples, 300, 0.05);
  console.log(JSON.stringify(coef, null, 2));
  console.log(`\nTrained on ${samples.length} samples. Paste into DEFAULT_COEFFICIENTS in lib/analytics/models/attrition-risk.ts.`);
  await prisma.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
