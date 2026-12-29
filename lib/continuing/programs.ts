"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { ceProgramCreateSchema, cpeOfferingCreateSchema } from "@/lib/continuing/schemas";
import { CE_ADMIN_ROLES, notifyCEStudent, type ActionResult } from "@/lib/continuing/shared";
import { notifyAdmins } from "@/lib/notifications/send";
import { revalidateTag } from "next/cache";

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

export async function createCEProgram(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = ceProgramCreateSchema.parse(input);
    const row = await withAudit(
      { action: "ce.program.create", entityType: "ContinuingEducationProgram", roles: [...CE_ADMIN_ROLES] },
      async (tx, actor) => {
        const created = await tx.continuingEducationProgram.create({
          data: {
            code: data.code, title: data.title, description: data.description ?? null,
            category: data.category, deliveryMode: data.deliveryMode,
            durationHours: data.durationHours, cpdUnits: data.cpdUnits,
            cpdUnitType: data.cpdUnitType ?? null, cpdCompetencyArea: data.cpdCompetencyArea ?? null,
            prcProfession: data.prcProfession ?? null, targetAudience: data.targetAudience ?? null,
            prerequisites: data.prerequisites ?? null,
            learningOutcomesJson: data.learningOutcomesJson as never,
            modulesJson: (data.modulesJson ?? null) as never,
            assessmentMethod: data.assessmentMethod ?? null, passingCriteria: data.passingCriteria ?? null,
            fee: data.fee, currency: data.currency,
            offerStartDate: data.offerStartDate ?? null, offerEndDate: data.offerEndDate ?? null,
            requiresAttendance: data.requiresAttendance,
            minimumAttendancePercent: data.minimumAttendancePercent,
            credentialsEnabled: data.credentialsEnabled,
            createdById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("ce-programs", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateCEProgram(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = ceProgramCreateSchema.partial().parse(input);
    const row = await withAudit(
      { action: "ce.program.update", entityType: "ContinuingEducationProgram", roles: [...CE_ADMIN_ROLES] },
      async (tx) => {
        const updated = await tx.continuingEducationProgram.update({
          where: { id },
          data: {
            ...(data.title !== undefined ? { title: data.title } : {}),
            ...(data.description !== undefined ? { description: data.description } : {}),
            ...(data.durationHours !== undefined ? { durationHours: data.durationHours } : {}),
            ...(data.cpdUnits !== undefined ? { cpdUnits: data.cpdUnits } : {}),
            ...(data.fee !== undefined ? { fee: data.fee } : {}),
            ...(data.minimumAttendancePercent !== undefined ? { minimumAttendancePercent: data.minimumAttendancePercent } : {}),
            ...(data.credentialsEnabled !== undefined ? { credentialsEnabled: data.credentialsEnabled } : {}),
            ...(data.learningOutcomesJson !== undefined ? { learningOutcomesJson: data.learningOutcomesJson as never } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    revalidateTag("ce-programs", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function deactivateCEProgram(id: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(1) }).parse({ reason });
    void parsed;
    const row = await withAudit(
      { action: "ce.program.deactivate", entityType: "ContinuingEducationProgram", roles: [...CE_ADMIN_ROLES] },
      async (tx, actor) => {
        const updated = await tx.continuingEducationProgram.update({
          where: { id },
          data: { isActive: false },
          select: { id: true },
        });
        void actor;
        return { entityId: id, value: updated };
      },
    );
    revalidateTag("ce-programs", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function createCPEOffering(programId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = cpeOfferingCreateSchema.parse(input);
    const row = await withAudit(
      { action: "ce.offering.create", entityType: "CPEOffering", roles: [...CE_ADMIN_ROLES] },
      async (tx, actor) => {
        await tx.continuingEducationProgram.findUniqueOrThrow({ where: { id: programId } });
        const created = await tx.cPEOffering.create({
          data: {
            programId,
            offeringCode: data.offeringCode,
            startDate: data.startDate, endDate: data.endDate,
            scheduleJson: (data.scheduleJson ?? null) as never,
            venue: data.venue ?? null, meetingUrl: data.meetingUrl ?? null,
            instructorIdsJson: data.instructorIdsJson as never,
            externalInstructorsJson: (data.externalInstructorsJson ?? null) as never,
            capacity: data.capacity,
            freeOffering: data.freeOffering,
            enrollmentOpenAt: data.enrollmentOpenAt ?? null,
            enrollmentCloseAt: data.enrollmentCloseAt ?? null,
            createdById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("ce-programs", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function openEnrollment(offeringId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "ce.offering.open", entityType: "CPEOffering", roles: [...CE_ADMIN_ROLES] },
      async (tx) => {
        const offering = await tx.cPEOffering.findUniqueOrThrow({ where: { id: offeringId } });
        if (!["PLANNED", "ENROLLMENT_CLOSED"].includes(offering.status)) {
          throw coded("INVALID_OFFERING_STATE", 409, `Cannot open enrollment from status ${offering.status}.`);
        }
        const updated = await tx.cPEOffering.update({ where: { id: offeringId }, data: { status: "OPEN" }, select: { id: true } });
        return { entityId: offeringId, value: updated };
      },
    );
    await notifyAdmins({ type: "ce.program.published", title: "CPE enrollment opened", body: `Offering ${offeringId} is now OPEN for enrollment.`, linkUrl: "/ce/offerings" }).catch(() => undefined);
    revalidateTag("ce-programs", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function closeEnrollment(offeringId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "ce.offering.close", entityType: "CPEOffering", roles: [...CE_ADMIN_ROLES] },
      async (tx) => {
        const updated = await tx.cPEOffering.update({ where: { id: offeringId }, data: { status: "ENROLLMENT_CLOSED" }, select: { id: true } });
        return { entityId: offeringId, value: updated };
      },
    );
    revalidateTag("ce-programs", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function cancelOffering(offeringId: string, reason: string): Promise<ActionResult<{ id: string; notified: number }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(1) }).parse({ reason });
    const enrolled = await prisma.cPEEnrollment.findMany({
      where: { offeringId, status: { in: ["ENROLLED", "IN_PROGRESS"] } },
      select: { ceStudentId: true },
    });
    const row = await withAudit(
      { action: "ce.offering.cancel", entityType: "CPEOffering", roles: [...CE_ADMIN_ROLES] },
      async (tx) => {
        await tx.cPEOffering.update({ where: { id: offeringId }, data: { status: "CANCELLED" } });
        await tx.cPEEnrollment.updateMany({
          where: { offeringId, status: { in: ["ENROLLED", "IN_PROGRESS"] } },
          data: { status: "CANCELLED" },
        });
        return { entityId: offeringId, value: { id: offeringId, notified: enrolled.length } };
      },
    );
    for (const e of enrolled) {
      await notifyCEStudent(e.ceStudentId, {
        type: "ce.enrollment.cancelled",
        title: "CPE offering cancelled",
        body: `Your CPE offering was cancelled: ${parsed.reason}. Fees are refunded via the original payment method (Phase 8 reversal).`,
        linkUrl: "/my-ce/enrollments",
      });
    }
    revalidateTag("ce-programs", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}
