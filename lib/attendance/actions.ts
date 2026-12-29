"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { assertSectionOwnership } from "@/lib/faculty/actions";
import { summarizeAttendance } from "@/lib/attendance/compliance";
import { effectiveMinAttendance } from "@/lib/attendance/defaults";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  return toActionError(err);
}

const sessionSchema = z.object({
  sectionId: z.string().min(1),
  sessionDate: z.coerce.date(),
  sessionType: z.enum(["REGULAR", "MAKEUP", "EXAM", "LAB", "FIELD_TRIP", "ONLINE"]).default("REGULAR"),
  startTime: z.coerce.date(),
  endTime: z.coerce.date(),
  topic: z.string().trim().optional(),
}).refine((s) => s.endTime > s.startTime, { message: "endTime must be after startTime." });

export async function createAttendanceSession(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = sessionSchema.parse(input);
    await assertSectionOwnership(data.sectionId);
    const result = await withAudit(
      { action: "attendance.session.create", entityType: "AttendanceSession", roles: ["FACULTY", "ADMIN", "REGISTRAR"] },
      async (tx, actor) => {
        const row = await tx.attendanceSession.create({
          data: { ...data, createdById: actor.id },
          select: { id: true },
        });
        return { entityId: row.id, value: { id: row.id } };
      },
    );
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

const recordsSchema = z.array(z.object({
  studentId: z.string().min(1),
  status: z.enum(["PRESENT", "ABSENT", "LATE", "EXCUSED", "INCOMPLETE"]),
  minutesLate: z.coerce.number().int().min(0).optional(),
  remarks: z.string().optional(),
})).min(1);

export async function recordAttendance(sessionId: string, recordsInput: unknown): Promise<ActionResult<{ saved: number }>> {
  try {
    const records = recordsSchema.parse(recordsInput);
    const session = await prisma.attendanceSession.findUniqueOrThrow({ where: { id: sessionId } });
    if (session.deletedAt) throw new Error("Attendance session was deleted.");
    await assertSectionOwnership(session.sectionId);
    const result = await withAudit(
      { action: "attendance.record.bulk", entityType: "AttendanceSession", roles: ["FACULTY", "ADMIN", "REGISTRAR"] },
      async (tx, actor) => {
        for (const r of records) {
          await tx.attendanceRecord.upsert({
            where: { sessionId_studentId: { sessionId, studentId: r.studentId } },
            update: { status: r.status, minutesLate: r.minutesLate ?? null, remarks: r.remarks ?? null, recordedById: actor.id, recordedAt: new Date() },
            create: { sessionId, studentId: r.studentId, status: r.status, minutesLate: r.minutesLate ?? null, remarks: r.remarks ?? null, recordedById: actor.id },
          });
        }
        return { entityId: sessionId, value: { saved: records.length } };
      },
    );
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function updateAttendanceRecord(
  recordId: string,
  input: { status: string; remarks?: string; minutesLate?: number },
): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({
      status: z.enum(["PRESENT", "ABSENT", "LATE", "EXCUSED", "INCOMPLETE"]),
      remarks: z.string().optional(),
      minutesLate: z.coerce.number().int().min(0).optional(),
    }).parse(input);
    const record = await prisma.attendanceRecord.findUniqueOrThrow({ where: { id: recordId }, include: { session: true } });
    await assertSectionOwnership(record.session.sectionId);
    await withAudit(
      { action: "attendance.record.update", entityType: "AttendanceRecord", roles: ["FACULTY", "ADMIN", "REGISTRAR"], loadBefore: async () => record },
      async (tx) => {
        await tx.attendanceRecord.update({ where: { id: recordId }, data: parsed });
        return { entityId: recordId, value: { id: recordId } };
      },
    );
    return { ok: true, data: { id: recordId } };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteAttendanceSession(sessionId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await prisma.attendanceSession.findUniqueOrThrow({ where: { id: sessionId }, include: { section: { include: { term: true } } } });
    await assertSectionOwnership(session.sectionId);
    if (session.section.term.endDate < new Date()) {
      throw new Error("Attendance sessions for ended terms cannot be deleted.");
    }
    await withAudit(
      { action: "attendance.session.delete", entityType: "AttendanceSession", roles: ["FACULTY", "ADMIN", "REGISTRAR"], loadBefore: async () => session },
      async (tx) => {
        await tx.attendanceSession.update({ where: { id: sessionId }, data: { deletedAt: new Date() } });
        return { entityId: sessionId, value: { id: sessionId } };
      },
    );
    return { ok: true, data: { id: sessionId } };
  } catch (err) {
    return fail(err);
  }
}

export async function getSectionAttendanceSummary(sectionId: string): Promise<ActionResult<Record<string, unknown>[]>> {
  try {
    await assertSectionOwnership(sectionId);
    const [section, enrollments, records] = await Promise.all([
      prisma.section.findUniqueOrThrow({ where: { id: sectionId }, include: { subject: true } }),
      prisma.enrollment.findMany({
        where: { sectionId, softDeleted: false, status: { in: ["ENROLLED", "COMPLETED", "PENDING"] } },
        include: { student: { select: { id: true, studentId: true, firstName: true, lastName: true } } },
        orderBy: { student: { lastName: "asc" } },
      }),
      prisma.attendanceRecord.findMany({ where: { session: { sectionId, deletedAt: null } } }),
    ]);
    const minimum = effectiveMinAttendance(section.subject);
    const rows = enrollments.map((e) => {
      const counts = summarizeAttendance(records.filter((r) => r.studentId === e.studentId).map((r) => r.status));
      return {
        studentId: e.studentId,
        studentNumber: e.student.studentId,
        name: `${e.student.lastName}, ${e.student.firstName}`,
        ...counts,
        minimumPercent: minimum,
        compliant: minimum === null || counts.percent === null ? null : counts.percent >= minimum,
      };
    });
    return { ok: true, data: rows as unknown as Record<string, unknown>[] };
  } catch (err) {
    return fail(err);
  }
}

export async function getStudentAttendance(studentId: string, termId?: string): Promise<ActionResult<Record<string, unknown>[]>> {
  try {
    const actor = await requireUser();
    if (actor.role === "STUDENT") {
      const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
      if (!me?.linkedStudentId || me.linkedStudentId !== studentId) throw new ForbiddenError("Students may view only their own attendance.");
    } else if (actor.role === "PARENT") {
      const link = await prisma.studentGuardian.findFirst({
        where: { studentId, guardian: { userId: actor.id }, consentToShare: true, consentRevokedAt: null },
        select: { sharedResourcesJson: true },
      });
      const resources = (link?.sharedResourcesJson as string[] | null) ?? [];
      if (!link || !resources.includes("attendance")) throw new ForbiddenError("Consent does not include attendance.");
    } else if (actor.role !== "ADMIN" && actor.role !== "REGISTRAR" && actor.role !== "FACULTY" && actor.role !== "COUNSELOR") {
      throw new ForbiddenError("Forbidden.");
    }
    const sections = await prisma.section.findMany({
      where: { enrollments: { some: { studentId, softDeleted: false } }, ...(termId ? { termId } : {}) },
      include: { subject: true, term: true },
    });
    const out: Record<string, unknown>[] = [];
    for (const section of sections) {
      const records = await prisma.attendanceRecord.findMany({
        where: { studentId, session: { sectionId: section.id, deletedAt: null } },
        orderBy: { session: { sessionDate: "asc" } },
        include: { session: true },
      });
      const counts = summarizeAttendance(records.map((r) => r.status));
      const minimum = effectiveMinAttendance(section.subject);
      out.push({
        sectionId: section.id,
        subjectCode: section.subject.code,
        termCode: section.term.code,
        ...counts,
        minimumPercent: minimum,
        compliant: minimum === null || counts.percent === null ? null : counts.percent >= minimum,
        sessions: records.map((r) => ({
          date: r.session.sessionDate.toISOString().slice(0, 10),
          status: r.status,
          minutesLate: r.minutesLate,
          remarks: r.remarks,
        })),
      });
    }
    return { ok: true, data: out };
  } catch (err) {
    return fail(err);
  }
}
