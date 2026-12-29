import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getActiveHolds } from "@/lib/holds/checks";
import { computeDegreeAuditPure, type DegreeAuditComputation } from "@/lib/degree-audit/compute";

export type { DegreeAuditComputation };

/** Resolve applicable curriculum: exact version match (Student.curriculumVersion) else latest active for program. */
export async function resolveCurriculum(studentId: string, curriculumId?: string) {
  if (curriculumId) return prisma.curriculum.findUniqueOrThrow({ where: { id: curriculumId } });
  const student = await prisma.student.findUniqueOrThrow({ where: { id: studentId } });
  const byVersion = await prisma.curriculum.findFirst({
    where: { program: student.program, version: student.curriculumVersion, isActive: true },
  });
  if (byVersion) return byVersion;
  return prisma.curriculum.findFirst({
    where: { program: student.program, isActive: true, effectiveFrom: { lte: new Date() } },
    orderBy: { effectiveFrom: "desc" },
  });
}

async function fetchAndCompute(studentId: string, curriculumId?: string): Promise<{ computation: DegreeAuditComputation; curriculumId: string }> {
  const curriculum = await resolveCurriculum(studentId, curriculumId);
  if (!curriculum) throw new Error("No active curriculum found for this student's program.");
  const [requirements, completed, transfers, holds] = await Promise.all([
    prisma.curriculumRequirement.findMany({ where: { curriculumId: curriculum.id }, include: { subject: { select: { code: true } } } }),
    prisma.enrollment.findMany({
      where: { studentId, status: "COMPLETED", gradeApproved: true, softDeleted: false },
      include: { section: { include: { subject: true } } },
    }),
    prisma.transferCredit.findMany({
      where: { studentId, status: "APPROVED", mappedSubjectId: { not: null } },
      include: { mappedSubject: true },
    }),
    getActiveHolds(studentId),
  ]);
  const hasBlockingHold = holds.some(
    (h) => h.severity === "BLOCKING" && (((h.blocksJson as string[]) ?? []).includes("graduation")),
  );
  const computation = computeDegreeAuditPure({
    curriculum: {
      id: curriculum.id,
      totalUnits: curriculum.totalUnits,
      gwaMinimum: curriculum.gwaMinimum,
      residencyUnits: curriculum.residencyUnits,
      program: curriculum.program,
    },
    requirements: requirements.map((r) => ({ ...r, subjectCode: r.subject?.code ?? null })),
    completed: completed.map((e) => ({
      subjectId: e.section.subjectId,
      subjectCode: e.section.subject.code,
      units: e.section.subject.units,
      grade: e.grade,
      program: e.section.subject.program,
    })),
    transferCredits: transfers.map((t) => ({
      mappedSubjectId: t.mappedSubjectId!,
      mappedSubjectCode: t.mappedSubject?.code ?? "",
      externalUnits: t.externalUnits,
      externalGrade: t.externalGrade,
      subjectUnits: t.mappedSubject?.units,
    })),
    hasBlockingHold,
  });
  return { computation, curriculumId: curriculum.id };
}

/** Cached read-side computation (no persistence). */
export async function getDegreeAuditCached(studentId: string, curriculumId?: string): Promise<DegreeAuditComputation & { curriculumId: string }> {
  "use cache";
  cacheTag("degree-audit", `degree-audit-student-${studentId}`, `degree-audit-student-${studentId}-${curriculumId ?? "default"}`);
  cacheLife("minutes");
  const { computation, curriculumId: cid } = await fetchAndCompute(studentId, curriculumId);
  return { ...computation, curriculumId: cid };
}

/** Full compute + persist latest DegreeAudit row for the student+curriculum. */
export async function computeDegreeAudit(studentId: string, curriculumId?: string): Promise<DegreeAuditComputation & { curriculumId: string }> {
  const { computation, curriculumId: cid } = await fetchAndCompute(studentId, curriculumId);
  const latest = await prisma.degreeAudit.findFirst({
    where: { studentId, curriculumId: cid },
    orderBy: { computedAt: "desc" },
  });
  const data = {
    studentId,
    curriculumId: cid,
    status: computation.status,
    unitsCompleted: computation.unitsCompleted,
    unitsRemaining: computation.unitsRemaining,
    gwa: computation.gwa,
    residencyMet: computation.residencyMet,
    remainingJson: computation.remaining as never,
    requirementStatesJson: computation.requirementStates as never,
  };
  if (latest) {
    await prisma.degreeAudit.update({ where: { id: latest.id }, data: { ...data, computedAt: new Date() } });
  } else {
    await prisma.degreeAudit.create({ data });
  }
  return { ...computation, curriculumId: cid };
}
