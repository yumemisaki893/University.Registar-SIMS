import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { evaluateStudentRisk } from "@/lib/warnings/evaluator";
import { writeAudit } from "@/lib/audit/log";
import { authorizeCron } from "@/lib/retention/guard";
import { notify } from "@/lib/notifications/send";

/** Daily 05:00 UTC early-warning sweep over active-term students (reuses evaluator via actions gather path inline). */
export async function GET(request: Request) {
  if (!authorizeCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const term = await prisma.term.findFirst({ where: { active: true } });
  if (!term) return NextResponse.json({ ok: true, students: 0, created: 0 });
  const students = await prisma.student.findMany({
    where: { softDeleted: false, enrollments: { some: { termId: term.id, softDeleted: false } } },
    select: { id: true, adviserId: true },
    take: 2000,
  });
  let created = 0;
  for (const s of students) {
    const enrollments = await prisma.enrollment.findMany({
      where: { studentId: s.id, termId: term.id, softDeleted: false },
      include: { section: { include: { subject: true } } },
    });
    const units = enrollments.reduce((n, e) => n + e.section.subject.units, 0);
    const alerts = evaluateStudentRisk({
      attendance: [],
      currentTermGrades: enrollments.map((e) => ({ subjectCode: e.section.subject.code, computedGrade: e.grade ? Number(e.grade) : null })),
      previousTermAverage: null,
      balance: "0",
      balanceThreshold: "5000",
      hasOverdueInstallment: false,
      activeSanctions: [],
      enrolledUnits: units,
      normalLoadUnits: 21,
      daysSinceLastEngagement: null,
      enrolledInActiveTerm: enrollments.length > 0,
    });
    const open = await prisma.earlyWarningAlert.findMany({ where: { studentId: s.id, termId: term.id, resolvedAt: null }, select: { category: true } });
    const openCats = new Set(open.map((o) => o.category));
    for (const alert of alerts) {
      if (openCats.has(alert.category)) continue;
      const row = await prisma.earlyWarningAlert.create({
        data: { studentId: s.id, termId: term.id, category: alert.category, severity: alert.severity, rationale: alert.rationale, dataSnapshotJson: alert.dataSnapshot as never },
        select: { id: true },
      });
      created += 1;
      await writeAudit({
        actorId: null,
        action: "warning.raised",
        entityType: "EarlyWarningAlert",
        entityId: row.id,
        after: { actorKind: "system", category: alert.category, severity: alert.severity, studentId: s.id },
      }).catch(() => undefined);
      if (alert.severity === "HIGH" || alert.severity === "CRITICAL") {
        const counselors = await prisma.user.findMany({ where: { role: "COUNSELOR" }, select: { id: true } });
        for (const c of counselors) {
          await notify({ recipientId: c.id, type: "warning.raised", title: `${alert.severity} alert`, body: alert.rationale, linkUrl: `/counselor/students/${s.id}` }).catch(() => undefined);
        }
      }
    }
  }
  return NextResponse.json({ ok: true, students: students.length, created });
}
