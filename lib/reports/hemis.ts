"use server";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { writeAudit } from "@/lib/audit/log";

/**
 * CHED HEMIS/HEIDA-ready enrollment extract.
 * This is a MANUAL UPLOAD artifact: the JSON/CSV is downloaded and uploaded to the
 * CHED portal by staff. No direct CHED API submission is attempted.
 * Column names follow HEMIS terminology (institution, term, student, program,
 * course/section aggregates) so mapping to the portal template is mechanical.
 */

export type HemisExtract = {
  generatedAt: string;
  generatedBy: string;
  term: { code: string; academicYear: string; semester: string; label: string } | null;
  studentEnrollments: Record<string, unknown>[];
  subjectSections: Record<string, unknown>[];
};

/** Builds the extract payload WITHOUT auditing (used for page preview). */
export async function buildHemisExtract(termId: string, actorId: string): Promise<HemisExtract> {
  const term = await prisma.term.findUnique({ where: { id: termId } });
  const enrollments = await prisma.enrollment.findMany({
    where: { termId, softDeleted: false },
    orderBy: [{ student: { studentId: "asc" } }],
    include: {
      student: { select: { studentId: true, lrn: true, firstName: true, lastName: true, email: true, program: true, yearLevel: true, gender: true, status: true } },
      section: { include: { subject: true } },
    },
  });
  const sections = await prisma.section.findMany({
    where: { termId },
    include: { subject: true },
  });

  return {
    generatedAt: new Date().toISOString(),
    generatedBy: actorId,
    term: term
      ? { code: term.code, academicYear: term.academicYear, semester: term.semester, label: term.label }
      : null,
    studentEnrollments: enrollments.map((e) => ({
      termCode: term?.code ?? termId,
      academicYear: term?.academicYear ?? null,
      semester: term?.semester ?? null,
      studentNumber: e.student.studentId,
      lrn: e.student.lrn,
      studentName: `${e.student.lastName}, ${e.student.firstName}`,
      email: e.student.email,
      program: e.student.program,
      yearLevel: e.student.yearLevel,
      gender: e.student.gender,
      studentStatus: e.student.status,
      courseCode: e.section.subject.code,
      courseTitle: e.section.subject.title,
      courseUnits: e.section.subject.units,
      sectionCode: e.section.sectionCode,
      enrollmentStatus: e.status,
      grade: e.grade,
      enrolledAt: e.enrolledAt.toISOString(),
    })),
    subjectSections: sections.map((s) => ({
      termCode: term?.code ?? termId,
      courseCode: s.subject.code,
      courseTitle: s.subject.title,
      courseUnits: s.subject.units,
      program: s.subject.program,
      curriculumVersion: s.subject.curriculumVersion,
      yearLevel: s.subject.yearLevel,
      sectionCode: s.sectionCode,
      instructor: s.instructor,
      room: s.room,
      capacity: s.capacity,
      enrolledCount: s.enrolledCount,
      seatsRemaining: Math.max(0, s.capacity - s.enrolledCount),
      isActive: s.isActive,
    })),
  };
}

/** Download action: builds the extract AND writes the audit row (one per download). */
export async function exportEnrollmentExtract(termId: string): Promise<HemisExtract> {
  const actor = await requireRole("ADMIN", "REGISTRAR");
  const payload = await buildHemisExtract(termId, actor.id);
  await writeAudit({
    actorId: actor.id,
    action: "report.hemis.export",
    entityType: "Term",
    entityId: termId,
    after: {
      termCode: payload.term?.code ?? termId,
      studentEnrollments: payload.studentEnrollments.length,
      subjectSections: payload.subjectSections.length,
    },
  });
  return payload;
}

/** HEIDA program-level extract: per-program enrollment aggregates for a term. */
export async function buildProgramExtract(termId: string) {
  const term = await prisma.term.findUnique({ where: { id: termId } });
  const enrollments = await prisma.enrollment.findMany({
    where: { termId, softDeleted: false, status: { in: ["ENROLLED", "COMPLETED"] } },
    include: { student: { select: { program: true, yearLevel: true, gender: true } }, section: { include: { subject: true } } },
  });
  const groups = new Map<string, { program: string; yearLevel: number; students: Set<string>; enrollments: number; units: number; male: number; female: number }>();
  for (const e of enrollments) {
    const key = `${e.student.program}|${e.student.yearLevel}`;
    const g = groups.get(key) ?? { program: e.student.program, yearLevel: e.student.yearLevel, students: new Set<string>(), enrollments: 0, units: 0, male: 0, female: 0 };
    if (!g.students.has(e.studentId)) {
      g.students.add(e.studentId);
      if (e.student.gender === "MALE") g.male += 1;
      else if (e.student.gender === "FEMALE") g.female += 1;
    }
    g.enrollments += 1;
    g.units += e.section.subject.units;
    groups.set(key, g);
  }
  return {
    generatedAt: new Date().toISOString(),
    term: term ? { code: term.code, academicYear: term.academicYear, semester: term.semester } : null,
    programRows: [...groups.values()].map((g) => ({
      termCode: term?.code ?? termId,
      program: g.program,
      yearLevel: g.yearLevel,
      studentCount: g.students.size,
      enrollmentCount: g.enrollments,
      totalUnits: g.units,
      maleCount: g.male,
      femaleCount: g.female,
    })),
  };
}

export async function exportProgramExtract(termId: string) {
  const actor = await requireRole("ADMIN", "REGISTRAR");
  const payload = await buildProgramExtract(termId);
  await writeAudit({
    actorId: actor.id,
    action: "report.heida.export",
    entityType: "Term",
    entityId: termId,
    after: { termCode: payload.term?.code ?? termId, programRows: payload.programRows.length },
  });
  return payload;
}

/** Graduates by academic year (AY window Aug–Jul matched against updatedAt). */
export async function buildGraduateExtract(academicYear: string) {
  const startYear = Number(academicYear.slice(0, 4)) || new Date().getFullYear();
  const from = new Date(`${startYear}-08-01T00:00:00.000Z`);
  const to = new Date(`${startYear + 1}-08-01T00:00:00.000Z`);
  const rows = await prisma.student.findMany({
    where: { status: "GRADUATED", softDeleted: false, updatedAt: { gte: from, lt: to } },
    orderBy: [{ program: "asc" }, { lastName: "asc" }],
    select: { studentId: true, lrn: true, firstName: true, lastName: true, program: true, curriculumVersion: true, gender: true, updatedAt: true },
  });
  return {
    generatedAt: new Date().toISOString(),
    academicYear,
    graduates: rows.map((s) => ({
      studentNumber: s.studentId,
      lrn: s.lrn,
      studentName: `${s.lastName}, ${s.firstName}`,
      program: s.program,
      curriculumVersion: s.curriculumVersion,
      gender: s.gender,
      graduatedAt: s.updatedAt.toISOString(),
    })),
  };
}

export async function exportGraduateExtract(academicYear: string) {
  const actor = await requireRole("ADMIN", "REGISTRAR");
  const payload = await buildGraduateExtract(academicYear);
  await writeAudit({
    actorId: actor.id,
    action: "report.graduates.export",
    entityType: "Student",
    after: { academicYear, count: payload.graduates.length },
  });
  return payload;
}
