"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import {
  assignmentCreateSchema, billingGenerateSchema, checkInSchema, checkOutSchema,
  dormitoryCreateSchema, incidentCreateSchema, roomCreateSchema,
} from "@/lib/campus/schemas";
import { assertCampusAccess } from "@/lib/campus/scope";
import { dec } from "@/lib/finance/money";
import { notifyStudent } from "@/lib/notifications/send";
import { revalidateTag } from "next/cache";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  if (err && typeof err === "object" && "code" in err && "status" in err) {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  return toActionError(err);
}

function coded(code: string, status: number, message: string): Error {
  const e = new Error(message);
  Object.assign(e, { code, status });
  return e;
}

const DORM = ["ADMIN", "DORM_MANAGER"] as const;

export async function createDormitory(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = dormitoryCreateSchema.parse(input);
    const row = await withAudit(
      { action: "dorm.create", entityType: "Dormitory", roles: [...DORM] },
      async (tx) => {
        const created = await tx.dormitory.create({
          data: {
            code: data.code, name: data.name, gender: data.gender, address: data.address ?? null,
            capacity: data.capacity, monthlyRate: dec(data.monthlyRate) as never,
            securityDeposit: dec(data.securityDeposit) as never,
            wardenId: data.wardenId ?? null, campusId: data.campusId ?? null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateDormitory(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = dormitoryCreateSchema.partial().parse(input);
    const row = await withAudit(
      { action: "dorm.update", entityType: "Dormitory", roles: [...DORM] },
      async (tx) => {
        const updated = await tx.dormitory.update({
          where: { id },
          data: {
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.capacity !== undefined ? { capacity: data.capacity } : {}),
            ...(data.monthlyRate !== undefined ? { monthlyRate: dec(data.monthlyRate) as never } : {}),
            ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
          } as never,
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function createRoom(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = roomCreateSchema.parse(input);
    const row = await withAudit(
      { action: "dorm.room.create", entityType: "DormitoryRoom", roles: [...DORM] },
      async (tx) => {
        const created = await tx.dormitoryRoom.create({
          data: {
            dormitoryId: data.dormitoryId, roomNumber: data.roomNumber, floor: data.floor,
            capacity: data.capacity, roomType: data.roomType,
            hasAircon: data.hasAircon, hasPrivateBath: data.hasPrivateBath,
            monthlyRate: data.monthlyRate !== undefined ? (dec(data.monthlyRate) as never) : null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function assignStudentToRoom(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("ADMIN", "DORM_MANAGER");
    const data = assignmentCreateSchema.parse(input);
    const result = await prisma.$transaction(async (tx) => {
      const student = await tx.student.findUniqueOrThrow({ where: { id: data.studentId }, select: { gender: true, campusId: true } });
      await assertCampusAccess(actor.role, student.campusId);
      const room = await tx.dormitoryRoom.findUniqueOrThrow({
        where: { id: data.roomId },
        include: { dormitory: true },
      });
      if (room.dormitory.gender !== "COED" && room.dormitory.gender !== student.gender) {
        throw coded("GENDER_MISMATCH", 422, `Student gender ${student.gender} is incompatible with ${room.dormitory.gender} dormitory.`);
      }
      if (room.currentOccupancy >= room.capacity) {
        throw coded("ROOM_FULL", 409, "Room is at full capacity.");
      }
      const duplicate = await tx.dormitoryAssignment.findFirst({
        where: {
          studentId: data.studentId, academicYear: data.academicYear, semester: data.semester,
          status: { in: ["RESERVED", "CHECKED_IN"] },
        },
        select: { id: true },
      });
      if (duplicate) throw coded("DUPLICATE_ASSIGNMENT", 409, "Student already has an active assignment for this term.");
      const rate = room.monthlyRate ?? room.dormitory.monthlyRate;
      const created = await tx.dormitoryAssignment.create({
        data: {
          roomId: data.roomId, studentId: data.studentId,
          academicYear: data.academicYear, semester: data.semester,
          bedNumber: data.bedNumber ?? null,
          expectedCheckOutAt: data.expectedCheckOutAt ?? null,
          assignedById: actor.id, monthlyRate: rate,
          securityDepositPaid: data.securityDepositPaid,
        },
        select: { id: true },
      });
      await tx.dormitoryRoom.update({ where: { id: data.roomId }, data: { currentOccupancy: { increment: 1 } } });
      await tx.dormitory.update({ where: { id: room.dormitoryId }, data: { currentOccupancy: { increment: 1 } } });
      await writeAudit({
        actorId: actor.id, action: "dorm.assignment.create", entityType: "DormitoryAssignment", entityId: created.id, tx,
        after: { roomId: data.roomId, studentId: data.studentId },
      });
      return created;
    });
    return { ok: true, data: result };
  } catch (err) { return fail(err); }
}

export async function checkInStudent(assignmentId: string, input?: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = checkInSchema.parse(input ?? {});
    const row = await withAudit(
      { action: "dorm.checkin", entityType: "DormitoryAssignment", roles: [...DORM] },
      async (tx) => {
        const updated = await tx.dormitoryAssignment.update({
          where: { id: assignmentId },
          data: { status: "CHECKED_IN", checkInAt: parsed.checkInAt ?? new Date() },
          select: { id: true, studentId: true },
        });
        return { entityId: assignmentId, value: updated };
      },
    );
    const assignment = await prisma.dormitoryAssignment.findUniqueOrThrow({ where: { id: assignmentId }, select: { studentId: true } });
    await notifyStudent(assignment.studentId, {
      type: "dorm.checkin.confirmed", title: "Dormitory check-in confirmed",
      body: "Your dormitory check-in has been recorded.", linkUrl: "/my-dormitory",
    }).catch(() => undefined);
    void row;
    return { ok: true, data: { id: assignmentId } };
  } catch (err) { return fail(err); }
}

export async function checkOutStudent(assignmentId: string, input?: unknown): Promise<ActionResult<{ id: string; damageBillingAvailable: boolean }>> {
  try {
    const parsed = checkOutSchema.parse(input ?? {});
    const actor = await requireRole("ADMIN", "DORM_MANAGER");
    const result = await prisma.$transaction(async (tx) => {
      const assignment = await tx.dormitoryAssignment.findUniqueOrThrow({
        where: { id: assignmentId },
        include: { room: true },
      });
      await tx.dormitoryAssignment.update({
        where: { id: assignmentId },
        data: { status: "CHECKED_OUT", checkOutAt: new Date(), notes: parsed.damageNotes ?? assignment.notes },
      });
      await tx.dormitoryRoom.update({ where: { id: assignment.roomId }, data: { currentOccupancy: { decrement: 1 } } });
      await tx.dormitory.update({ where: { id: assignment.room.dormitoryId }, data: { currentOccupancy: { decrement: 1 } } });
      await writeAudit({
        actorId: actor.id, action: "dorm.checkout", entityType: "DormitoryAssignment", entityId: assignmentId, tx,
        after: { damageNotes: parsed.damageNotes ?? null },
      });
      return assignment;
    });
    await notifyStudent(result.studentId, {
      type: "dorm.checkout.confirmed", title: "Dormitory check-out recorded",
      body: "Your dormitory check-out has been recorded.", linkUrl: "/my-dormitory",
    }).catch(() => undefined);
    return { ok: true, data: { id: assignmentId, damageBillingAvailable: !!parsed.damageNotes } };
  } catch (err) { return fail(err); }
}

export async function generateMonthlyBillings(input: unknown): Promise<ActionResult<{ created: number }>> {
  try {
    const data = billingGenerateSchema.parse(input);
    const actor = await requireRole("ADMIN", "DORM_MANAGER");
    const monthStart = new Date(Date.UTC(data.month.getUTCFullYear(), data.month.getUTCMonth(), 1));
    const assignments = await prisma.dormitoryAssignment.findMany({
      where: { academicYear: data.academicYear, semester: data.semester, status: "CHECKED_IN" },
      select: { id: true, monthlyRate: true },
    });
    let created = 0;
    for (const a of assignments) {
      const row = await prisma.dormitoryBilling.upsert({
        where: { assignmentId_billingMonth: { assignmentId: a.id, billingMonth: monthStart } },
        update: {},
        create: {
          assignmentId: a.id, billingMonth: monthStart,
          amount: a.monthlyRate,
          dueDate: new Date(monthStart.getTime() + 15 * 86400000),
        },
        select: { id: true },
      }).catch(() => null);
      if (row) created++;
    }
    await writeAudit({
      actorId: actor.id, action: "dorm.billing.generate", entityType: "DormitoryBilling", entityId: null,
      after: { academicYear: data.academicYear, semester: data.semester, month: monthStart.toISOString(), created },
    }).catch(() => undefined);
    revalidateTag("dorm-occupancy", "max");
    return { ok: true, data: { created } };
  } catch (err) { return fail(err); }
}

export async function recordDormitoryPayment(billingId: string, input: { paymentReference: string; paidAt?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ paymentReference: z.string().trim().min(1), paidAt: z.coerce.date().optional() }).parse(input);
    const row = await withAudit(
      { action: "dorm.payment.record", entityType: "DormitoryBilling", roles: [...DORM] },
      async (tx) => {
        const updated = await tx.dormitoryBilling.update({
          where: { id: billingId },
          data: { status: "PAID", paidAt: parsed.paidAt ?? new Date(), paymentReference: parsed.paymentReference },
          select: { id: true },
        });
        return { entityId: billingId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function reportDormIncident(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const data = incidentCreateSchema.parse(input);
    const row = await withAudit(
      { action: "dorm.incident.report", entityType: "DormitoryIncident", roles: ["ADMIN", "DORM_MANAGER", "STUDENT", "FACULTY", "REGISTRAR"] },
      async (tx) => {
        const created = await tx.dormitoryIncident.create({
          data: {
            dormitoryId: data.dormitoryId, studentId: data.studentId,
            occurredAt: data.occurredAt, reportedById: actor.id,
            category: data.category, severity: data.severity,
            description: data.description, actionTaken: data.actionTaken ?? null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function escalateDormIncident(incidentId: string): Promise<ActionResult<{ conductIncidentId: string }>> {
  try {
    const actor = await requireRole("ADMIN", "DORM_MANAGER");
    const incident = await prisma.dormitoryIncident.findUniqueOrThrow({ where: { id: incidentId } });
    const escalated = incident.severity === "SERIOUS" || incident.severity === "CRITICAL" || incident.severity === "MODERATE"
      || incident.category === "SUBSTANCE_VIOLATION" || incident.category === "SAFETY_VIOLATION";
    if (!escalated) {
      return { ok: false, error: { code: "ESCALATION_NOT_REQUIRED", status: 422, message: "This incident does not meet escalation thresholds." } };
    }
    const result = await prisma.$transaction(async (tx) => {
      const conduct = await tx.disciplinaryIncident.create({
        data: {
          studentId: incident.studentId,
          category: incident.category === "SUBSTANCE_VIOLATION" ? "DRUG_OFFENSE" : incident.category === "SAFETY_VIOLATION" ? "NON_COMPLIANCE" : "OTHER",
          severity: incident.severity === "CRITICAL" ? "CRITICAL" : incident.severity === "SERIOUS" ? "SERIOUS" : "MODERATE",
          description: `[Dormitory escalation] ${incident.description}`,
          occurredAt: incident.occurredAt,
          location: `Dormitory ${incident.dormitoryId}`,
          reportedById: actor.id,
          reportedByRole: "DORM_MANAGER",
          status: "REPORTED",
        },
        select: { id: true },
      });
      await tx.dormitoryIncident.update({
        where: { id: incidentId },
        data: { resolutionStatus: "ESCALATED", linkedConductIncidentId: conduct.id },
      });
      await writeAudit({
        actorId: actor.id, action: "dorm.incident.escalate", entityType: "DormitoryIncident", entityId: incidentId, tx,
        after: { conductIncidentId: conduct.id },
      });
      return conduct;
    });
    await notifyStudent(incident.studentId, {
      type: "dorm.incident.escalated", title: "Dormitory incident escalated",
      body: "A dormitory incident involving you was referred to the conduct process. See /conduct in your portal or contact Student Affairs.",
      linkUrl: "/my-dormitory",
    }).catch(() => undefined);
    return { ok: true, data: { conductIncidentId: result.id } };
  } catch (err) { return fail(err); }
}

export async function checkInVisitor(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("ADMIN", "DORM_MANAGER");
    const data = z.object({
      dormitoryId: z.string().min(1), studentVisitedId: z.string().min(1),
      visitorName: z.string().trim().min(1), visitorContact: z.string().optional(),
      visitorRelation: z.string().optional(), purpose: z.string().optional(),
    }).parse(input);
    const row = await withAudit(
      { action: "dorm.visitor.checkin", entityType: "DormitoryVisitor", roles: [...DORM] },
      async (tx) => {
        const created = await tx.dormitoryVisitor.create({
          data: { ...data, recordedById: actor.id },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function checkOutVisitor(visitorId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "dorm.visitor.checkout", entityType: "DormitoryVisitor", roles: [...DORM] },
      async (tx) => {
        const updated = await tx.dormitoryVisitor.update({
          where: { id: visitorId },
          data: { checkOutAt: new Date() },
          select: { id: true },
        });
        return { entityId: visitorId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function getDormitoryOccupancyReport() {
  const dorms = await prisma.dormitory.findMany({ include: { rooms: true } }).catch(() => []);
  return dorms.map((d) => ({
    dormitory: d.name, code: d.code, capacity: d.capacity, occupancy: d.currentOccupancy,
    rate: d.capacity ? Math.round((d.currentOccupancy / d.capacity) * 100) : 0,
    rooms: d.rooms.length,
  }));
}

export async function getDormitoryBillingReport(month: string) {
  const start = new Date(month);
  const rows = await prisma.dormitoryBilling.groupBy({
    by: ["status"],
    where: { billingMonth: start },
    _count: { _all: true },
    _sum: { amount: true },
  }).catch(() => []);
  return rows;
}
