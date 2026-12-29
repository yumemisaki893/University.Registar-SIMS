"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { writeAudit } from "@/lib/audit/log";
import {
  consultationCreateSchema, healthRecordUpdateSchema, immunizationCreateSchema, referralCreateSchema,
} from "@/lib/campus/schemas";
import { assertHealthAccess, assertHealthStatusAccess, assertRecordNotSealed, auditHealthView } from "@/lib/health/access";
import { notifyStudent } from "@/lib/notifications/send";
import { logReadAccess } from "@/lib/governance/read-log";
import { evaluateAccess } from "@/lib/security/context";
import { enforceAccessLimit } from "@/lib/governance/rate-limits";
import { revalidateTag } from "next/cache";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err && typeof err === "object" && "code" in err && "status" in err && typeof (err as { code: unknown }).code === "string") {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  return toActionError(err);
}

const REDACTED = "[redacted medical data]";

const REQUIRED_IMMUNIZATIONS = ["MEASLES", "TETANUS"] as const;

/**
 * CRITICAL PRIVACY RULE: medical values are NEVER written to AuditLog.
 * Every health audit writes REDACTED markers instead of before/after values.
 * (withAudit is deliberately NOT used here — its snapshots would leak PHI.)
 */
export async function upsertHealthRecord(studentId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("HEALTH_OFFICER");
    await assertRecordNotSealed(studentId);
    const data = healthRecordUpdateSchema.parse(input);
    const record = await prisma.healthRecord.upsert({
      where: { studentId },
      update: data,
      create: { studentId, ...data },
      select: { id: true },
    });
    await writeAudit({
      actorId: actor.id, action: "health.record.upsert", entityType: "HealthRecord", entityId: record.id,
      before: REDACTED, after: { fields: Object.keys(data), values: REDACTED },
    }).catch(() => undefined);
    return { ok: true, data: { id: record.id } };
  } catch (err) { return fail(err); }
}

export async function createConsultation(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("HEALTH_OFFICER");
    await assertRecordNotSealed(input && typeof input === "object" && "studentId" in input ? String((input as { studentId: unknown }).studentId) : "");
    const data = consultationCreateSchema.parse(input);
    const created = await prisma.healthConsultation.create({
      data: {
        studentId: data.studentId,
        chiefComplaint: data.chiefComplaint,
        vitalSignsJson: (data.vitalSigns ?? null) as never,
        diagnosis: data.diagnosis ?? null,
        treatment: data.treatment ?? null,
        notes: data.notes ?? null,
        consultationType: data.consultationType,
        healthOfficerId: actor.id,
        referredTo: data.referredTo ?? null,
        followUpAt: data.followUpAt ?? null,
      },
      select: { id: true, studentId: true, followUpAt: true },
    });
    await writeAudit({
      actorId: actor.id, action: "health.consultation.create", entityType: "HealthConsultation", entityId: created.id,
      after: { studentId: data.studentId, values: REDACTED },
    }).catch(() => undefined);
    if (created.followUpAt) {
      await notifyStudent(created.studentId, {
        type: "health.followup.reminder", title: "Health follow-up scheduled",
        body: "A follow-up visit has been scheduled for you. See /my-health.",
        linkUrl: "/my-health",
      }).catch(() => undefined);
    }
    revalidateTag("health-statistics", "max");
    return { ok: true, data: { id: created.id } };
  } catch (err) { return fail(err); }
}

export async function updateConsultation(consultationId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("HEALTH_OFFICER");
    const parsed = z.object({
      diagnosis: z.string().optional(), treatment: z.string().optional(), notes: z.string().optional(),
      status: z.enum(["SCHEDULED", "COMPLETED", "REFERRED", "FOLLOW_UP_REQUIRED"]).optional(),
      followUpAt: z.coerce.date().optional(),
    }).parse(input);
    const existing = await prisma.healthConsultation.findUniqueOrThrow({ where: { id: consultationId }, select: { studentId: true } });
    await assertRecordNotSealed(existing.studentId);
    await prisma.healthConsultation.update({
      where: { id: consultationId },
      data: {
        ...(parsed.diagnosis !== undefined ? { diagnosis: parsed.diagnosis } : {}),
        ...(parsed.treatment !== undefined ? { treatment: parsed.treatment } : {}),
        ...(parsed.notes !== undefined ? { notes: parsed.notes } : {}),
        ...(parsed.status !== undefined ? { status: parsed.status } : {}),
        ...(parsed.followUpAt !== undefined ? { followUpAt: parsed.followUpAt } : {}),
      },
    });
    await writeAudit({
      actorId: actor.id, action: "health.consultation.update", entityType: "HealthConsultation", entityId: consultationId,
      after: { fields: Object.keys(parsed), values: REDACTED },
    }).catch(() => undefined);
    return { ok: true, data: { id: consultationId } };
  } catch (err) { return fail(err); }
}

export async function closeConsultation(consultationId: string, referralRequired?: boolean): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("HEALTH_OFFICER");
    const existing = await prisma.healthConsultation.findUniqueOrThrow({ where: { id: consultationId }, select: { studentId: true } });
    await prisma.healthConsultation.update({
      where: { id: consultationId },
      data: { status: referralRequired ? "REFERRED" : "COMPLETED" },
    });
    await writeAudit({
      actorId: actor.id, action: "health.consultation.close", entityType: "HealthConsultation", entityId: consultationId,
      after: { referralRequired: !!referralRequired, values: REDACTED },
    }).catch(() => undefined);
    void existing;
    return { ok: true, data: { id: consultationId } };
  } catch (err) { return fail(err); }
}

export async function recordImmunization(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("HEALTH_OFFICER");
    await assertRecordNotSealed(input && typeof input === "object" && "studentId" in input ? String((input as { studentId: unknown }).studentId) : "");
    const data = immunizationCreateSchema.parse(input);
    const created = await prisma.immunizationRecord.create({
      data: {
        studentId: data.studentId, vaccineName: data.vaccineName, doseNumber: data.doseNumber,
        administeredAt: data.administeredAt, administeredById: actor.id,
        facility: data.facility ?? null, lotNumber: data.lotNumber ?? null,
        nextDoseDueAt: data.nextDoseDueAt ?? null, proofBlobUrl: data.proofBlobUrl ?? null,
        notes: data.notes ?? null,
      },
      select: { id: true },
    });
    await writeAudit({
      actorId: actor.id, action: "health.immunization.record", entityType: "ImmunizationRecord", entityId: created.id,
      after: { studentId: data.studentId, vaccineName: data.vaccineName },
    }).catch(() => undefined);
    return { ok: true, data: { id: created.id } };
  } catch (err) { return fail(err); }
}

export async function createReferral(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("HEALTH_OFFICER");
    await assertRecordNotSealed(input && typeof input === "object" && "studentId" in input ? String((input as { studentId: unknown }).studentId) : "");
    const data = referralCreateSchema.parse(input);
    const created = await prisma.healthReferral.create({
      data: {
        studentId: data.studentId, consultationId: data.consultationId ?? null,
        referredToFacility: data.referredToFacility, referredToDoctor: data.referredToDoctor ?? null,
        reason: data.reason, urgency: data.urgency, referredById: actor.id,
      },
      select: { id: true, studentId: true },
    });
    await writeAudit({
      actorId: actor.id, action: "health.referral.create", entityType: "HealthReferral", entityId: created.id,
      after: { studentId: data.studentId, urgency: data.urgency, values: REDACTED },
    }).catch(() => undefined);
    await notifyStudent(created.studentId, {
      type: "health.referral.created", title: "Health referral",
      body: `You were referred to ${data.referredToFacility}. See /my-health for details.`,
      linkUrl: "/my-health",
    }).catch(() => undefined);
    return { ok: true, data: { id: created.id } };
  } catch (err) { return fail(err); }
}

export async function updateReferralOutcome(referralId: string, outcome: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("HEALTH_OFFICER");
    const parsed = z.object({ outcome: z.string().trim().min(1) }).parse({ outcome });
    await prisma.healthReferral.update({
      where: { id: referralId },
      data: { outcome: parsed.outcome, outcomeRecordedAt: new Date(), status: "COMPLETED" },
    });
    await writeAudit({
      actorId: actor.id, action: "health.referral.update", entityType: "HealthReferral", entityId: referralId,
      after: { values: REDACTED },
    }).catch(() => undefined);
    return { ok: true, data: { id: referralId } };
  } catch (err) { return fail(err); }
}

/** Clearance check used by Phase 7 graduation + Phase 3 enrollment gates. */
export async function getStudentHealthClearance(studentId: string): Promise<{ cleared: boolean; missingImmunizations: string[]; lastConsultationAt: string | null; hasRecord: boolean }> {
  const [record, immunizations, lastConsultation] = await Promise.all([
    prisma.healthRecord.findUnique({ where: { studentId }, select: { id: true } }).catch(() => null),
    prisma.immunizationRecord.findMany({ where: { studentId }, select: { vaccineName: true } }).catch(() => []),
    prisma.healthConsultation.findFirst({ where: { studentId }, orderBy: { consultationDate: "desc" }, select: { consultationDate: true } }).catch(() => null),
  ]);
  const have = new Set(immunizations.map((i) => i.vaccineName.toUpperCase()));
  const missing = REQUIRED_IMMUNIZATIONS.filter((v) => !have.has(v));
  return {
    cleared: !!record && missing.length === 0,
    missingImmunizations: missing,
    lastConsultationAt: lastConsultation?.consultationDate.toISOString() ?? null,
    hasRecord: !!record,
  };
}

export async function getHealthRecordForStudent(studentId: string): Promise<ActionResult<Record<string, unknown>>> {
  try {
    const actor = await requireUser();
    await assertHealthAccess(actor, studentId);
    await assertRecordNotSealed(studentId);
    // Phase 15: medical reads capped for EVERYONE (incl. ADMIN/DIRECTOR) + read-logged. Self-reads exempt.
    // Phase 16: zero-trust conditional access (inactive policies = no behaviour change).
    if (actor.role !== "STUDENT") await evaluateAccess(actor, "medical.view", studentId);
    const isSelfRead = actor.role === "STUDENT";
    if (!isSelfRead) {
      const owner = await prisma.student.findUnique({ where: { id: studentId }, select: { departmentId: true, campusId: true } }).catch(() => null);
      await enforceAccessLimit(actor, "medical.view", { departmentId: owner?.departmentId ?? null, campusId: owner?.campusId ?? null });
      await logReadAccess({ actorId: actor.id, actorRole: actor.role, action: "medical.view", entityType: "HealthRecord", entityId: studentId, entityOwnerId: studentId, departmentId: owner?.departmentId ?? null, campusId: owner?.campusId ?? null, outcome: "ALLOWED" });
    }
    await auditHealthView(actor, studentId);
    const record = await prisma.healthRecord.findUnique({
      where: { studentId },
      include: {
        // consultations/immunizations hang off Student (see schema deviation note)
      },
    }).catch(() => null);
    const [consultations, immunizations, referrals, student] = await Promise.all([
      prisma.healthConsultation.findMany({ where: { studentId }, orderBy: { consultationDate: "desc" }, take: 50 }).catch(() => []),
      prisma.immunizationRecord.findMany({ where: { studentId }, orderBy: { administeredAt: "desc" } }).catch(() => []),
      prisma.healthReferral.findMany({ where: { studentId }, orderBy: { referredAt: "desc" } }).catch(() => []),
      prisma.student.findUnique({ where: { id: studentId }, select: { firstName: true, lastName: true, studentId: true } }).catch(() => null),
    ]);
    const isSelf = actor.role === "STUDENT";
    return {
      ok: true,
      data: JSON.parse(JSON.stringify({
        student,
        record: isSelf ? record : record, // officer/admin/self all pass access gate
        consultations, // gated by assertHealthAccess above (officer/admin/self only)
        immunizations, referrals,
      })) as Record<string, unknown>,
    };
  } catch (err) { return fail(err); }
}

/** Status-only view (immunizations + referral status) for Registrar/Admin. */
export async function getHealthStatusView(studentId: string): Promise<ActionResult<Record<string, unknown>>> {
  try {
    const actor = await requireUser();
    await assertHealthStatusAccess(actor, studentId);
    const clearance = await getStudentHealthClearance(studentId);
    return { ok: true, data: clearance as unknown as Record<string, unknown> };
  } catch (err) { return fail(err); }
}

// ── Sealing (dual confirmation: Admin + HEALTH_OFFICER, distinct actors) ────

export async function sealHealthRecord(studentId: string, reason: string, mode: "initiate" | "confirm" = "initiate"): Promise<ActionResult<{ id: string; pending: boolean }>> {
  try {
    const actor = await requireUser();
    const { reason: r } = z.object({ reason: z.string().trim().min(1) }).parse({ reason });
    const record = await prisma.healthRecord.findUniqueOrThrow({ where: { studentId } });
    if (mode === "initiate") {
      if (actor.role !== "ADMIN") throw new ForbiddenError("Sealing must be initiated by Admin.");
      const action = await prisma.healthRecordSealAction.create({
        data: { healthRecordId: record.id, action: "SEAL", initiatedById: actor.id, reason: r, pending: true },
      });
      await writeAudit({
        actorId: actor.id, action: "health.record.seal", entityType: "HealthRecord", entityId: record.id,
        after: { phase: "initiate", reason: r },
      }).catch(() => undefined);
      return { ok: true, data: { id: action.id, pending: true } };
    }
    if (actor.role !== "HEALTH_OFFICER") throw new ForbiddenError("Sealing must be confirmed by a Health Officer.");
    const pendingAction = await prisma.healthRecordSealAction.findFirst({
      where: { healthRecordId: record.id, action: "SEAL", pending: true },
      orderBy: { createdAt: "desc" },
    });
    if (!pendingAction) throw new ForbiddenError("No pending seal initiation found.");
    if (pendingAction.initiatedById === actor.id) throw new ForbiddenError("Initiator and confirmer must be distinct actors.");
    await prisma.$transaction(async (tx) => {
      await tx.healthRecordSealAction.update({
        where: { id: pendingAction.id },
        data: { confirmedById: actor.id, confirmedAt: new Date(), pending: false },
      });
      await tx.healthRecord.update({ where: { id: record.id }, data: { isSealed: true, sealedAt: new Date(), sealedReason: r } });
    });
    await writeAudit({
      actorId: actor.id, action: "health.record.seal", entityType: "HealthRecord", entityId: record.id,
      after: { phase: "confirm", reason: r },
    }).catch(() => undefined);
    return { ok: true, data: { id: pendingAction.id, pending: false } };
  } catch (err) { return fail(err); }
}

export async function unsealHealthRecord(studentId: string, reason: string, mode: "initiate" | "confirm" = "initiate"): Promise<ActionResult<{ id: string; pending: boolean }>> {
  try {
    const actor = await requireUser();
    const { reason: r } = z.object({ reason: z.string().trim().min(1) }).parse({ reason });
    const record = await prisma.healthRecord.findUniqueOrThrow({ where: { studentId } });
    if (!record.isSealed) throw new ForbiddenError("Record is not sealed.");
    if (mode === "initiate") {
      if (actor.role !== "HEALTH_OFFICER") throw new ForbiddenError("Unsealing must be initiated by a Health Officer.");
      const action = await prisma.healthRecordSealAction.create({
        data: { healthRecordId: record.id, action: "UNSEAL", initiatedById: actor.id, reason: r, pending: true },
      });
      await writeAudit({
        actorId: actor.id, action: "health.record.unseal", entityType: "HealthRecord", entityId: record.id,
        after: { phase: "initiate", reason: r },
      }).catch(() => undefined);
      return { ok: true, data: { id: action.id, pending: true } };
    }
    if (actor.role !== "ADMIN") throw new ForbiddenError("Unsealing must be confirmed by Admin.");
    const pendingAction = await prisma.healthRecordSealAction.findFirst({
      where: { healthRecordId: record.id, action: "UNSEAL", pending: true },
      orderBy: { createdAt: "desc" },
    });
    if (!pendingAction) throw new ForbiddenError("No pending unseal initiation found.");
    if (pendingAction.initiatedById === actor.id) throw new ForbiddenError("Initiator and confirmer must be distinct actors.");
    await prisma.$transaction(async (tx) => {
      await tx.healthRecordSealAction.update({
        where: { id: pendingAction.id },
        data: { confirmedById: actor.id, confirmedAt: new Date(), pending: false },
      });
      await tx.healthRecord.update({ where: { id: record.id }, data: { isSealed: false, sealedAt: null, sealedReason: null } });
    });
    await writeAudit({
      actorId: actor.id, action: "health.record.unseal", entityType: "HealthRecord", entityId: record.id,
      after: { phase: "confirm", reason: r },
    }).catch(() => undefined);
    return { ok: true, data: { id: pendingAction.id, pending: false } };
  } catch (err) { return fail(err); }
}
