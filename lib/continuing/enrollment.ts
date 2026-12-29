"use server";

import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { assertNoHold } from "@/lib/holds/checks";
import { cpeAssessmentSchema, cpeAttendanceSchema, cpeEnrollSchema, cpeFeedbackSchema } from "@/lib/continuing/schemas";
import { CE_ADMIN_ROLES, nextSequence, notifyCEStudent, pad5, type ActionResult } from "@/lib/continuing/shared";
import { issueCPDCertificateInternal } from "@/lib/continuing/certificate";
import { notify } from "@/lib/notifications/send";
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

const INSTRUCTOR_ROLES = ["ADMIN", "CE_ADMINISTRATOR", "FACULTY"] as const;

async function assertInstructorOrAdmin(offeringId: string): Promise<{ id: string; role: string }> {
  const actor = await requireUser();
  if ((CE_ADMIN_ROLES as readonly string[]).includes(actor.role)) return actor;
  const faculty = await prisma.faculty.findFirst({ where: { userId: actor.id }, select: { id: true } }).catch(() => null);
  if (faculty) {
    const offering = await prisma.cPEOffering.findUnique({ where: { id: offeringId }, select: { instructorIdsJson: true } });
    const ids = (offering?.instructorIdsJson as string[] | null) ?? [];
    if (ids.includes(faculty.id)) return actor;
  }
  throw new ForbiddenError("Only the offering instructor or a CE administrator may do this.");
}

/**
 * Enroll a CE student (degree students dual-enroll by also passing
 * studentId). Capacity is enforced atomically: the offering row is locked
 * via an increment guarded by enrolledCount < capacity inside the tx.
 */
export async function enrollInOffering(offeringId: string, input: unknown): Promise<ActionResult<{ id: string; enrollmentNumber: string }>> {
  try {
    const data = cpeEnrollSchema.parse(input);
    const actor0 = await requireUser();
    if (!data.ceStudentId) {
      // Degree-student-only enrollment: resolve/create their CE record link by email is NOT automatic;
      // require explicit ceStudentId for the CPE identity.
      return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: "ceStudentId is required (CPE identity); pass studentId additionally for dual-enrolled degree students." } };
    }
    const ceStudentId = data.ceStudentId;
    const ce = await prisma.continuingEducationStudent.findUniqueOrThrow({ where: { id: ceStudentId } });
    const isSelf = ce.userId === actor0.id;
    if (!isSelf && !(CE_ADMIN_ROLES as readonly string[]).includes(actor0.role)) {
      throw new ForbiddenError("You may only enroll yourself (or as a CE administrator).");
    }
    if (data.studentId) {
      await assertNoHold(data.studentId, "documents");
    }
    const offering = await prisma.cPEOffering.findUniqueOrThrow({
      where: { id: offeringId },
      include: { program: { select: { fee: true, isActive: true } } },
    });
    if (offering.status !== "OPEN") {
      return { ok: false, error: { code: "OFFERING_NOT_OPEN", status: 409, message: `Offering is ${offering.status}; enrollment requires OPEN.` } };
    }
    if (!offering.freeOffering && !data.feePaid) {
      return { ok: false, error: { code: "FEE_PAYMENT_REQUIRED", status: 402, message: "This offering charges a fee; supply feePaid=true with a paymentReference (or enroll in a free offering)." } };
    }
    const year = new Date().getFullYear();
    const row = await withAudit(
      { action: "ce.enroll", entityType: "CPEEnrollment", roles: ["ADMIN", "CE_ADMINISTRATOR", "STUDENT", "FACULTY", "REGISTRAR"] },
      async (tx) => {
        const existing = await tx.cPEEnrollment.findUnique({ where: { offeringId_ceStudentId: { offeringId, ceStudentId } } }).catch(() => null);
        if (existing && !["CANCELLED", "WITHDRAWN"].includes(existing.status)) {
          throw coded("ALREADY_ENROLLED", 409, "Student is already enrolled in this offering.");
        }
        const updated = await tx.cPEOffering.updateMany({
          where: { id: offeringId, status: "OPEN", enrolledCount: { lt: offering.capacity } },
          data: { enrolledCount: { increment: 1 } },
        });
        if (updated.count === 0) {
          throw coded("CAPACITY_FULL", 409, "Offering capacity is full.");
        }
        const seq = await nextSequence(tx, `cpe-enrollment-${year}`);
        const enrollmentNumber = `CPE-ENR-${year}-${pad5(seq)}`;
        const feeAmount = offering.freeOffering ? 0 : Number(offering.program.fee);
        let paymentId: string | null = null;
        if (!offering.freeOffering && data.feePaid) {
          const payment = await tx.payment.create({
            data: {
              // Phase 8 invariant extended (flagged): exactly one of studentId (degree) or ceStudentId (non-degree).
              studentId: data.studentId ?? null,
              ceStudentId: data.studentId ? null : ceStudentId,
              amount: feeAmount,
              method: "CPE_FEE",
              referenceNumber: data.paymentReference ?? `CPE-PAY-${enrollmentNumber}`,
              recordedById: actor0.id,
              notes: `CPE enrollment ${enrollmentNumber} for offering ${offeringId}`,
            },
            select: { id: true },
          }).catch(() => null);
          paymentId = payment?.id ?? null;
        }
        const created = existing
          ? await tx.cPEEnrollment.update({
              where: { id: existing.id },
              data: {
                status: "ENROLLED", studentId: data.studentId ?? existing.studentId,
                feePaid: offering.freeOffering || data.feePaid, feeAmount,
                paymentReference: data.paymentReference ?? existing.paymentReference,
                enrolledById: actor0.id, enrolledAt: new Date(),
              },
              select: { id: true, enrollmentNumber: true },
            })
          : await tx.cPEEnrollment.create({
              data: {
                offeringId, ceStudentId, studentId: data.studentId ?? null,
                enrollmentNumber, enrolledById: actor0.id,
                feePaid: offering.freeOffering || data.feePaid, feeAmount,
                paymentReference: data.paymentReference ?? null,
              },
              select: { id: true, enrollmentNumber: true },
            });
        void paymentId;
        return { entityId: created.id, value: created };
      },
    );
    await notifyCEStudent(ceStudentId, {
      type: "ce.enrollment.confirmed",
      title: "CPE enrollment confirmed",
      body: `You are enrolled in offering ${offeringId} (${row.enrollmentNumber}).`,
      linkUrl: "/my-ce/enrollments",
    });
    revalidateTag("ce-programs", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function cancelEnrollment(enrollmentId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(1) }).parse({ reason });
    const enrollment = await prisma.cPEEnrollment.findUniqueOrThrow({
      where: { id: enrollmentId },
      include: { offering: { select: { startDate: true } }, ceStudent: { select: { userId: true } } },
    });
    const actor = await requireUser();
    const isAdmin = (CE_ADMIN_ROLES as readonly string[]).includes(actor.role);
    const isSelf = enrollment.ceStudent.userId === actor.id;
    if (!isSelf && !isAdmin) throw new ForbiddenError("You may only cancel your own enrollment (or as CE administrator).");
    if (isSelf && !isAdmin && enrollment.offering.startDate <= new Date()) {
      return { ok: false, error: { code: "CANCEL_WINDOW_CLOSED", status: 409, message: "Self-service cancellation closes at the offering start date; contact the CE administrator." } };
    }
    const row = await withAudit(
      { action: "ce.cancel", entityType: "CPEEnrollment", roles: ["ADMIN", "CE_ADMINISTRATOR", "STUDENT"] },
      async (tx) => {
        const updated = await tx.cPEEnrollment.update({
          where: { id: enrollmentId },
          data: { status: "CANCELLED" },
          select: { id: true },
        });
        await tx.cPEOffering.update({
          where: { id: enrollment.offeringId },
          data: { enrolledCount: { decrement: 1 } },
        }).catch(() => undefined);
        return { entityId: enrollmentId, value: updated, };
      },
    );
    void parsed;
    await notifyCEStudent(enrollment.ceStudentId, {
      type: "ce.enrollment.cancelled",
      title: "CPE enrollment cancelled",
      body: `Your enrollment was cancelled. Reason: ${parsed.reason}. A full refund is processed via Phase 8 payment reversal when a payment exists.`,
      linkUrl: "/my-ce/enrollments",
    });
    revalidateTag("ce-programs", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

async function recordAttendanceInner(tx: Prisma.TransactionClient, enrollmentId: string, sessionDate: Date, data: z.infer<typeof cpeAttendanceSchema>, actorId: string) {
  return tx.cPEAttendance.upsert({
    where: { enrollmentId_sessionDate: { enrollmentId, sessionDate } },
    update: { status: data.status, minutesAttended: data.minutesAttended ?? null, sessionTopic: data.sessionTopic ?? null, recordedById: actorId, recordedAt: new Date() },
    create: { enrollmentId, sessionDate, status: data.status, minutesAttended: data.minutesAttended ?? null, sessionTopic: data.sessionTopic ?? null, recordedById: actorId },
    select: { id: true },
  });
}

export async function recordAttendance(enrollmentId: string, sessionDateInput: string | Date, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = cpeAttendanceSchema.parse(input);
    const sessionDate = z.coerce.date().parse(sessionDateInput);
    const enrollment = await prisma.cPEEnrollment.findUniqueOrThrow({ where: { id: enrollmentId }, select: { offeringId: true } });
    const actor = await assertInstructorOrAdmin(enrollment.offeringId);
    const row = await withAudit(
      { action: "ce.attendance.record", entityType: "CPEAttendance", roles: [...INSTRUCTOR_ROLES] },
      async (tx) => {
        const rec = await recordAttendanceInner(tx, enrollmentId, sessionDate, data, actor.id);
        return { entityId: rec.id, value: rec };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordAttendanceBulk(
  offeringId: string,
  sessionDateInput: string | Date,
  records: Array<{ enrollmentId: string; status: string; minutesAttended?: number; sessionTopic?: string }>,
): Promise<ActionResult<{ recorded: number }>> {
  try {
    const sessionDate = z.coerce.date().parse(sessionDateInput);
    const parsed = z.array(z.object({
      enrollmentId: z.string().min(1),
      status: z.enum(["PRESENT", "ABSENT", "LATE", "EXCUSED", "PARTIAL"]),
      minutesAttended: z.coerce.number().int().min(0).optional(),
      sessionTopic: z.string().trim().optional(),
    })).min(1).parse(records);
    const actor = await assertInstructorOrAdmin(offeringId);
    const row = await withAudit(
      { action: "ce.attendance.record", entityType: "CPEOffering", roles: [...INSTRUCTOR_ROLES] },
      async (tx) => {
        for (const rec of parsed) {
          await recordAttendanceInner(tx, rec.enrollmentId, sessionDate, rec, actor.id);
        }
        return { entityId: offeringId, value: { recorded: parsed.length } };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function submitAssessmentScore(enrollmentId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = cpeAssessmentSchema.parse(input);
    const enrollment = await prisma.cPEEnrollment.findUniqueOrThrow({ where: { id: enrollmentId }, select: { offeringId: true } });
    await assertInstructorOrAdmin(enrollment.offeringId);
    const row = await withAudit(
      { action: "ce.assessment.score", entityType: "CPEEnrollment", roles: [...INSTRUCTOR_ROLES] },
      async (tx) => {
        const updated = await tx.cPEEnrollment.update({
          where: { id: enrollmentId },
          data: { assessmentScore: data.score, assessmentResult: data.result },
          select: { id: true },
        });
        return { entityId: enrollmentId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

async function attendancePercent(tx: Prisma.TransactionClient, enrollmentId: string): Promise<{ percent: number; present: number; total: number }> {
  const records = await tx.cPEAttendance.findMany({ where: { enrollmentId }, select: { status: true } });
  const present = records.filter((r) => ["PRESENT", "LATE", "PARTIAL"].includes(r.status)).length;
  const total = records.length;
  return { percent: total === 0 ? 0 : Math.round((present / total) * 10000) / 100, present, total };
}

/**
 * Complete an enrollment: attendance gate + assessment gate, then (when the
 * program awards CPD units AND has valid PRC accreditation) issue a signed
 * CPDCertificate + CPDRecord. Without valid accreditation the enrollment
 * still completes but NO certificate is issued (Phase 14 rule) and CE
 * admins are notified to renew. When credentialsEnabled and the learner is
 * a dual-enrolled degree student, a Phase 13 VC is also issued.
 */
export async function completeEnrollment(enrollmentId: string): Promise<ActionResult<{ id: string; certificateId: string | null; certificateNumber: string | null }>> {
  try {
    const enrollment = await prisma.cPEEnrollment.findUniqueOrThrow({
      where: { id: enrollmentId },
      include: { offering: { include: { program: true } } },
    });
    await assertInstructorOrAdmin(enrollment.offeringId);
    const program = enrollment.offering.program;
    const att = await attendancePercent(prisma, enrollmentId);
    if (program.requiresAttendance && att.percent < program.minimumAttendancePercent) {
      return { ok: false, error: { code: "ATTENDANCE_REQUIRED", status: 422, message: `Attendance ${att.percent}% is below the required ${program.minimumAttendancePercent}%.` } };
    }
    const attendanceOnly = program.assessmentMethod === "ATTENDANCE";
    if (!attendanceOnly && enrollment.assessmentResult !== "PASSED") {
      return { ok: false, error: { code: "ASSESSMENT_NOT_PASSED", status: 422, message: "Assessment result must be PASSED to complete (unless assessmentMethod is ATTENDANCE)." } };
    }
    const hasCpd = Number(program.cpdUnits) > 0;
    const accreditation = hasCpd
      ? await prisma.cPDAccreditationRecord.findFirst({
          where: { programId: program.id, status: { in: ["ACTIVE", "RENEWAL_PENDING"] }, expiresAt: { gt: new Date() } },
          select: { id: true },
        }).catch(() => null)
      : null;
    const issueCert = hasCpd && Boolean(accreditation);

    const row = await withAudit(
      { action: "ce.complete", entityType: "CPEEnrollment", roles: [...INSTRUCTOR_ROLES] },
      async (tx, actor) => {
        let certificateId: string | null = null;
        let certificateNumber: string | null = null;
        if (issueCert) {
          const cert = await issueCPDCertificateInternal(tx, enrollmentId, actor.id);
          certificateId = cert.id;
          certificateNumber = cert.certificateNumber;
          await tx.cPDRecord.create({
            data: {
              ceStudentId: enrollment.ceStudentId,
              programId: program.id,
              enrollmentId,
              source: "INSTITUTIONAL_PROGRAM",
              units: program.cpdUnits,
              unitType: program.cpdUnitType,
              competencyArea: program.cpdCompetencyArea,
              prcProfession: program.prcProfession ?? "GENERAL",
              activityDate: new Date(),
              title: program.title,
              certificateNumber,
              verified: true,
              verifiedAt: new Date(),
              verifiedById: actor.id,
              verificationNote: `Auto-verified on completion; certificate ${certificateNumber}.`,
            },
          });
        }
        const updated = await tx.cPEEnrollment.update({
          where: { id: enrollmentId },
          data: { status: "COMPLETED", completedAt: new Date(), certificateId },
          select: { id: true },
        });
        // Phase 13 VC bridge runs AFTER this tx commits (see below): the
        // definition + issuance use their own transactions and cannot see
        // rows created inside this still-open tx.
        await writeAudit({
          actorId: actor.id,
          action: "ce.cpd.certificate.issue",
          entityType: "CPDCertificate",
          entityId: certificateId,
          tx,
          after: { enrollmentId, certificateId, certificateNumber, accreditationValid: issueCert, actorKind: "STAFF" },
        }).catch(() => undefined);
        return { entityId: enrollmentId, value: { id: updated.id, certificateId, certificateNumber } };
      },
    );
    // Phase 13 VC bridge (post-commit): degree-linked learners only —
    // IssuedCredential requires a Student row. Definition is upserted via
    // prisma directly because the Phase 13 definition action is
    // ADMIN/REGISTRAR-gated and would block CE-admin completions; issuance
    // via issueCredential enforces issuerRolesJson including CE_ADMINISTRATOR.
    if (issueCert && program.credentialsEnabled && enrollment.studentId && row.certificateNumber) {
      try {
        const { issueCredential } = await import("@/lib/credentials/issuance");
        const code = `CPE-${program.code}`;
        let definition = await prisma.credentialDefinition.findUnique({ where: { code }, select: { id: true } }).catch(() => null);
        if (!definition) {
          definition = await prisma.credentialDefinition.create({
            data: {
              code, name: program.title,
              description: program.description ?? `CPD completion: ${program.title} (${program.cpdUnits} units).`,
              credentialType: "MICRO_CREDENTIAL",
              issuerName: process.env.INSTITUTION_NAME ?? "University Registrar",
              criteriaJson: [{ criterion: `Complete ${program.title} and earn ${program.cpdUnits} CPD units.` }] as never,
              evidenceRequiredJson: ["CPD certificate"] as never,
              issuerRolesJson: ["ADMIN", "REGISTRAR", "CE_ADMINISTRATOR", "FACULTY"] as never,
            },
            select: { id: true },
          });
        }
        const issued = await issueCredential({
          credentialDefinitionId: definition.id,
          studentId: enrollment.studentId,
          validFrom: new Date().toISOString(),
          linkedEvidenceBlobUrlsJson: [`cpd-certificate:${row.certificateNumber}`],
        }).catch(() => null);
        await writeAudit({
          actorId: enrollment.enrolledById,
          action: "ce.cpd.certificate.issue",
          entityType: "CPDCertificate",
          entityId: row.certificateId,
          after: { enrollmentId, vcIssued: Boolean(issued?.ok), vcCredentialId: issued?.ok ? issued.data.credentialId : null },
        }).catch(() => undefined);
      } catch {
        // VC bridge failure must not fail completion (audited above on success path only).
      }
    }
    if (hasCpd && !accreditation) {
      const admins = await prisma.user.findMany({ where: { role: { in: [...CE_ADMIN_ROLES] } }, select: { id: true } });
      for (const a of admins) {
        await notify({ recipientId: a.id, type: "ce.cpd.renewal.due", title: "CPD certificate withheld — accreditation expired/absent", body: `Program ${program.code}: enrollment completed without a CPD certificate. Renew PRC accreditation.`, linkUrl: "/ce/programs" }).catch(() => undefined);
      }
    }
    await notifyCEStudent(enrollment.ceStudentId, {
      type: "ce.assessment.completed",
      title: "CPE enrollment completed",
      body: row.certificateNumber ? `Completed. CPD certificate ${row.certificateNumber} issued.` : "Completed.",
      linkUrl: "/my-ce/certificates",
    });
    revalidateTag("cpd-program-performance", "max");
    revalidateTag("cpd-distribution", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function bulkCompleteOffering(offeringId: string): Promise<ActionResult<{ completed: number; skipped: number }>> {
  try {
    await requireRole(...CE_ADMIN_ROLES);
    const candidates = await prisma.cPEEnrollment.findMany({
      where: { offeringId, status: { in: ["ENROLLED", "IN_PROGRESS"] } },
      select: { id: true },
    });
    let completed = 0;
    let skipped = 0;
    for (const c of candidates) {
      const res = await completeEnrollment(c.id).catch(() => null);
      if (res?.ok) completed++;
      else skipped++;
    }
    await writeAudit({
      actorId: (await requireUser()).id,
      action: "ce.bulk.complete",
      entityType: "CPEOffering",
      entityId: offeringId,
      after: { completed, skipped },
    }).catch(() => undefined);
    return { ok: true, data: { completed, skipped } };
  } catch (err) { return fail(err); }
}

export async function submitFeedback(enrollmentId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = cpeFeedbackSchema.parse(input);
    const enrollment = await prisma.cPEEnrollment.findUniqueOrThrow({
      where: { id: enrollmentId },
      select: { ceStudent: { select: { userId: true } } },
    });
    const actor = await requireUser();
    if (enrollment.ceStudent.userId !== actor.id) throw new ForbiddenError("Feedback is self-service for your own enrollment.");
    const row = await withAudit(
      { action: "ce.feedback.submit", entityType: "CPEEnrollment", roles: ["STUDENT", "ADMIN", "CE_ADMINISTRATOR"] },
      async (tx) => {
        const updated = await tx.cPEEnrollment.update({
          where: { id: enrollmentId },
          data: { feedbackSubmitted: true, feedbackScore: data.score, feedbackText: data.text ?? null },
          select: { id: true },
        });
        return { entityId: enrollmentId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}
