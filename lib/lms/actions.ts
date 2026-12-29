"use server";

import { z } from "zod";
import { createHmac } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { lmsCourseMappingSchema, lmsIntegrationCreateSchema, lmsSyncSchema } from "@/lib/phase13/schemas";
import { encryptSecret, decryptSecret } from "@/lib/lms/crypto";
import { getAdapter } from "@/lib/lms/adapters";
import { logger } from "@/lib/log";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  return toActionError(err);
}

const LMS_ADMIN = ["ADMIN", "LMS_INTEGRATION_ADMIN"] as const;

export async function configureLmsIntegration(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = lmsIntegrationCreateSchema.parse(input);
    const row = await withAudit(
      { action: "lms.integration.configure", entityType: "LmsIntegration", roles: [...LMS_ADMIN] },
      async (tx, actor) => {
        const created = await tx.lmsIntegration.create({
          data: {
            provider: data.provider, name: data.name, baseUrl: data.baseUrl,
            apiKeyEncrypted: encryptSecret(data.apiKey),
            apiSecretEncrypted: data.apiSecret ? encryptSecret(data.apiSecret) : null,
            webhookSecretEncrypted: data.webhookSecret ? encryptSecret(data.webhookSecret) : null,
            configuredById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function mapLmsCourse(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = lmsCourseMappingSchema.parse(input);
    const row = await withAudit(
      { action: "lms.course.map", entityType: "LmsCourseMapping", roles: [...LMS_ADMIN] },
      async (tx) => {
        const created = await tx.lmsCourseMapping.upsert({
          where: { lmsIntegrationId_sectionId: { lmsIntegrationId: data.lmsIntegrationId, sectionId: data.sectionId } },
          update: { lmsCourseId: data.lmsCourseId, lmsCourseName: data.lmsCourseName },
          create: data,
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

async function adapterFor(integrationId: string) {
  const integration = await prisma.lmsIntegration.findUniqueOrThrow({ where: { id: integrationId } });
  return { integration, adapter: getAdapter(integration.provider, { baseUrl: integration.baseUrl, apiKey: decryptSecret(integration.apiKeyEncrypted) }) };
}

async function startSyncLog(integrationId: string, syncType: string, actorId: string | null) {
  const log = await prisma.lmsSyncLog.create({
    data: { lmsIntegrationId: integrationId, syncType: syncType as never, status: "IN_PROGRESS" },
    select: { id: true },
  });
  void actorId;
  return log.id;
}

async function finishSyncLog(logId: string, processed: number, failed: number, details?: Record<string, unknown>) {
  await prisma.lmsSyncLog.update({
    where: { id: logId },
    data: {
      completedAt: new Date(), recordsProcessed: processed, recordsFailed: failed,
      status: failed === 0 ? "SUCCESS" : processed > 0 ? "PARTIAL_SUCCESS" : "FAILURE",
      detailsJson: (details ?? null) as never,
    },
  }).catch(() => undefined);
}

export async function discoverCourses(lmsIntegrationId: string): Promise<ActionResult<{ courses: { id: string; name: string }[] }>> {
  try {
    const actor = await requireRole("ADMIN", "LMS_INTEGRATION_ADMIN");
    const { adapter } = await adapterFor(lmsIntegrationId);
    const courses = await adapter.listCourses();
    await writeAudit({
      actorId: actor.id, action: "lms.discover.courses", entityType: "LmsIntegration", entityId: lmsIntegrationId,
      after: { count: courses.length },
    }).catch(() => undefined);
    return { ok: true, data: { courses } };
  } catch (err) { return fail(err); }
}

/** Roster comparison only — never creates enrollments (LMS is downstream, spec rule). */
export async function syncEnrollments(input: unknown): Promise<ActionResult<{ processed: number; failed: number; discrepancies: number }>> {
  try {
    const actor = await requireRole("ADMIN", "LMS_INTEGRATION_ADMIN");
    const data = lmsSyncSchema.parse(input);
    if (!data.sectionId) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: "sectionId required." } };
    const { adapter } = await adapterFor(data.lmsIntegrationId);
    const mapping = await prisma.lmsCourseMapping.findFirst({
      where: { lmsIntegrationId: data.lmsIntegrationId, sectionId: data.sectionId },
    });
    if (!mapping) return { ok: false, error: { code: "NOT_MAPPED", status: 422, message: "Section is not mapped to an LMS course." } };
    const logId = await startSyncLog(data.lmsIntegrationId, "ENROLLMENTS_IMPORT", actor.id);
    const roster = await adapter.listEnrollments(mapping.lmsCourseId);
    const local = await prisma.enrollment.findMany({
      where: { sectionId: data.sectionId, softDeleted: false, status: "ENROLLED" },
      select: { student: { select: { email: true, studentId: true } } },
    });
    const localEmails = new Set(local.map((e) => e.student.email.toLowerCase()));
    let discrepancies = 0;
    for (const r of roster) {
      if (r.email && !localEmails.has(r.email.toLowerCase())) discrepancies++;
    }
    await finishSyncLog(logId, roster.length, 0, { discrepancies, localCount: local.length });
    await prisma.lmsIntegration.update({ where: { id: data.lmsIntegrationId }, data: { lastSyncAt: new Date(), lastSyncStatus: "SUCCESS" } }).catch(() => undefined);
    await writeAudit({
      actorId: actor.id, action: "lms.sync.enrollments", entityType: "LmsIntegration", entityId: data.lmsIntegrationId,
      after: { sectionId: data.sectionId, rosterCount: roster.length, discrepancies },
    }).catch(() => undefined);
    return { ok: true, data: { processed: roster.length, failed: 0, discrepancies } };
  } catch (err) { return fail(err); }
}

export async function exportGradesToLms(input: unknown): Promise<ActionResult<{ processed: number; failed: number }>> {
  try {
    const actor = await requireRole("ADMIN", "LMS_INTEGRATION_ADMIN");
    const data = lmsSyncSchema.parse(input);
    if (!data.sectionId) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: "sectionId required." } };
    const { adapter } = await adapterFor(data.lmsIntegrationId);
    const mapping = await prisma.lmsCourseMapping.findFirst({
      where: { lmsIntegrationId: data.lmsIntegrationId, sectionId: data.sectionId },
    });
    if (!mapping) return { ok: false, error: { code: "NOT_MAPPED", status: 422, message: "Section is not mapped." } };
    const logId = await startSyncLog(data.lmsIntegrationId, "GRADES_EXPORT", actor.id);
    const enrollments = await prisma.enrollment.findMany({
      where: { sectionId: data.sectionId, softDeleted: false, gradeApproved: true, grade: { not: null } },
      include: { student: { select: { email: true } } },
    });
    // Idempotent: pushGrades upserts by user in the LMS; re-runs update, never duplicate.
    const payload = enrollments.map((e) => ({
      userId: e.student.email,
      score: e.grade ? Number(e.grade) : null,
    }));
    const result = await adapter.pushGrades(mapping.lmsCourseId, payload);
    const processed = enrollments.length;
    await finishSyncLog(logId, processed, result.failed, { pushed: result.processed, localGrades: processed });
    await writeAudit({
      actorId: actor.id, action: "lms.sync.grades.export", entityType: "LmsIntegration", entityId: data.lmsIntegrationId,
      after: { sectionId: data.sectionId, processed, failed: result.failed },
    }).catch(() => undefined);
    return { ok: true, data: { processed, failed: result.failed } };
  } catch (err) { return fail(err); }
}

/** Imported grades are PRE-FILL only — never written to Enrollment.grade (Phase 6 stays authoritative). */
export async function importGradesFromLms(input: unknown): Promise<ActionResult<{ prefill: { studentEmail: string; score: number | null }[] }>> {
  try {
    const actor = await requireRole("ADMIN", "LMS_INTEGRATION_ADMIN", "FACULTY");
    const data = lmsSyncSchema.parse(input);
    if (!data.sectionId) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: "sectionId required." } };
    const { adapter } = await adapterFor(data.lmsIntegrationId);
    const mapping = await prisma.lmsCourseMapping.findFirst({
      where: { lmsIntegrationId: data.lmsIntegrationId, sectionId: data.sectionId },
    });
    if (!mapping) return { ok: false, error: { code: "NOT_MAPPED", status: 422, message: "Section is not mapped." } };
    const logId = await startSyncLog(data.lmsIntegrationId, "GRADES_IMPORT", actor.id);
    const grades = await adapter.listGrades(mapping.lmsCourseId);
    await finishSyncLog(logId, grades.length, 0, { prefillOnly: true });
    await writeAudit({
      actorId: actor.id, action: "lms.sync.grades.import", entityType: "LmsIntegration", entityId: data.lmsIntegrationId,
      after: { sectionId: data.sectionId, count: grades.length, prefillOnly: true },
    }).catch(() => undefined);
    return { ok: true, data: { prefill: grades.map((g) => ({ studentEmail: g.userId, score: g.score })) } };
  } catch (err) { return fail(err); }
}

export async function importAttendanceFromLms(input: unknown): Promise<ActionResult<{ imported: number; skipped: number }>> {
  try {
    const actor = await requireRole("ADMIN", "LMS_INTEGRATION_ADMIN");
    const data = lmsSyncSchema.parse(input);
    if (!data.sectionId || !data.dateRange) {
      return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: "sectionId and dateRange required." } };
    }
    const { adapter } = await adapterFor(data.lmsIntegrationId);
    const mapping = await prisma.lmsCourseMapping.findFirst({
      where: { lmsIntegrationId: data.lmsIntegrationId, sectionId: data.sectionId },
    });
    if (!mapping) return { ok: false, error: { code: "NOT_MAPPED", status: 422, message: "Section is not mapped." } };
    const logId = await startSyncLog(data.lmsIntegrationId, "ATTENDANCE_IMPORT", actor.id);
    const entries = await adapter.listAttendance(mapping.lmsCourseId, data.dateRange.from, data.dateRange.to);
    const sessions = await prisma.attendanceSession.findMany({
      where: { sectionId: data.sectionId, sessionDate: { gte: data.dateRange.from, lte: data.dateRange.to } },
      select: { id: true, sessionDate: true },
    });
    const byDate = new Map(sessions.map((s) => [s.sessionDate.toISOString().slice(0, 10), s.id]));
    let imported = 0;
    let skipped = 0;
    for (const entry of entries) {
      const sessionId = byDate.get(entry.date.slice(0, 10));
      const student = await prisma.student.findFirst({ where: { email: entry.userId }, select: { id: true } }).catch(() => null);
      if (!sessionId || !student) { skipped++; continue; }
      const status = entry.status.toUpperCase() === "PRESENT" ? "PRESENT" : entry.status.toUpperCase() === "LATE" ? "LATE" : entry.status.toUpperCase() === "EXCUSED" ? "EXCUSED" : "ABSENT";
      await prisma.attendanceRecord.upsert({
        where: { sessionId_studentId: { sessionId, studentId: student.id } },
        update: { status: status as never, source: "LMS_IMPORTED" },
        create: { sessionId, studentId: student.id, status: status as never, source: "LMS_IMPORTED", recordedById: actor.id },
      }).then(() => imported++).catch(() => skipped++);
    }
    await finishSyncLog(logId, imported, skipped, { skipped });
    await writeAudit({
      actorId: actor.id, action: "lms.sync.attendance.import", entityType: "LmsIntegration", entityId: data.lmsIntegrationId,
      after: { sectionId: data.sectionId, imported, skipped },
    }).catch(() => undefined);
    return { ok: true, data: { imported, skipped } };
  } catch (err) { return fail(err); }
}

/** Webhook verification + idempotent processing (called by the API route). */
export async function processLmsWebhook(
  integrationId: string,
  eventId: string,
  eventType: string,
  payload: Record<string, unknown>,
  signature: string | null,
): Promise<{ processed: boolean; duplicate?: boolean; error?: string }> {
  const integration = await prisma.lmsIntegration.findUnique({ where: { id: integrationId } }).catch(() => null);
  if (!integration) return { processed: false, error: "integration not found" };
  const secret = integration.webhookSecretEncrypted ? decryptSecret(integration.webhookSecretEncrypted) : "";
  if (secret) {
    const expected = createHmac("sha256", secret).update(JSON.stringify(payload)).digest("hex");
    if (!signature || signature !== expected) return { processed: false, error: "invalid signature" };
  }
  const existing = await prisma.lmsWebhookEvent.findUnique({
    where: { lmsIntegrationId_eventId: { lmsIntegrationId: integrationId, eventId } },
  }).catch(() => null);
  if (existing) return { processed: true, duplicate: true };
  await prisma.lmsWebhookEvent.create({
    data: {
      lmsIntegrationId: integrationId, eventId, eventType,
      payloadJson: payload as never, processedAt: new Date(),
    },
  }).catch(() => undefined);
  logger.info("LMS webhook processed", { action: "lms.webhook.processed", eventType });
  await writeAudit({
    actorId: null, action: "lms.webhook.processed", entityType: "LmsIntegration", entityId: integrationId,
    after: { eventId, eventType },
  }).catch(() => undefined);
  return { processed: true };
}
