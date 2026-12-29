"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { writeAudit } from "@/lib/audit/log";
import { conversionOptionsSchema, reasonSchema } from "@/lib/admissions/schemas";
import { snapshotApplication } from "@/lib/admissions/application";
import { createStudentFromConversion } from "@/lib/sis/actions";
import { notifyApplicant } from "@/lib/admissions/communications";
import { getApplicantByToken } from "@/lib/admissions/session";
import { revalidateTag } from "next/cache";
import { logger } from "@/lib/log";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  if (err && typeof err === "object" && "code" in err && "status" in err) {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  return toActionError(err);
}

const requireCosign = () => process.env.ADMISSIONS_REQUIRE_REGISTRAR_COSIGN === "true";

export interface PreparedConversion {
  studentIdPreview: string;
  lrn: string | null;
  firstName: string;
  middleName: string | null;
  lastName: string;
  suffix: string | null;
  email: string;
  phone: string | null;
  address: string | null;
  dateOfBirth: string;
  gender: string;
  program: string;
  yearLevel: number;
  curriculumVersion: string;
  campusId: string | null;
  status: string;
  photoUrl: string | null;
  retentionClass: string;
}

/** Pure preview of the Student row conversion will create (no writes). */
export async function prepareConversion(applicationId: string, opts?: { lrnOverride?: string; campusId?: string; curriculumVersion?: string }): Promise<PreparedConversion> {
  const app = await prisma.application.findUniqueOrThrow({
    where: { id: applicationId },
    include: { applicant: { include: { guardians: true } }, cycle: true },
  });
  const photoDoc = await prisma.applicationDocument.findFirst({
    where: { applicationId, documentCode: "ID_PHOTO", requirementStatus: { in: ["UPLOADED", "VERIFIED"] } },
    select: { blobUrl: true },
  });
  let curriculumVersion = opts?.curriculumVersion ?? null;
  if (!curriculumVersion) {
    const curr = await prisma.curriculum.findFirst({
      where: { program: app.program, isActive: true },
      orderBy: { effectiveFrom: "desc" },
      select: { version: true },
    });
    curriculumVersion = curr?.version ?? "1.0";
  }
  const term = app.cycle.termId ? await prisma.term.findUnique({ where: { id: app.cycle.termId }, select: { code: true } }).catch(() => null) : null;
  void term;
  return {
    studentIdPreview: "(generated at conversion)",
    lrn: opts?.lrnOverride ?? app.applicant.lrn,
    firstName: app.applicant.firstName,
    middleName: app.applicant.middleName,
    lastName: app.applicant.lastName,
    suffix: app.applicant.suffix,
    email: app.applicant.email,
    phone: app.applicant.mobileNumber,
    address: [app.applicant.address, app.applicant.city, app.applicant.province].filter(Boolean).join(", ") || null,
    dateOfBirth: app.applicant.dateOfBirth.toISOString(),
    gender: app.applicant.gender,
    program: app.program,
    yearLevel: app.yearLevel,
    curriculumVersion,
    campusId: opts?.campusId ?? app.cycle.campusId,
    status: app.yearLevel === 1 ? "ACTIVE" : "INACTIVE",
    photoUrl: app.applicant.photoUrl ?? photoDoc?.blobUrl ?? null,
    retentionClass: "ACADEMIC_CRITICAL",
  };
}

/**
 * Atomic applicant→student conversion. Creates the Student ONLY via Phase 2's
 * createStudentFromConversion (inside this same transaction), copies guardians
 * (consent NOT assumed), migrates pre-approved scholarship grants and
 * pre-created transfer credits, and writes the provenance snapshot.
 * With ADMISSIONS_REQUIRE_REGISTRAR_COSIGN=true, the first call only creates a
 * ConversionApproval(PENDING); a REGISTRAR approval then re-invokes the commit.
 */
export async function convertApplicantToStudent(
  applicationId: string,
  options?: unknown,
): Promise<ActionResult<{ studentId: string; studentRecordId: string } | { pendingApproval: true; approvalId: string }>> {
  try {
    const actor = await requireRole("ADMIN", "ADMISSIONS_OFFICER");
    const opts = conversionOptionsSchema.parse(options ?? {});
    const app = await prisma.application.findUniqueOrThrow({
      where: { id: applicationId },
      include: { applicant: true, cycle: true },
    });
    if (app.status !== "OFFER_ACCEPTED") {
      return { ok: false, error: { code: "NOT_ACCEPTED", status: 409, message: `Application must be OFFER_ACCEPTED to convert (currently ${app.status}).` } };
    }
    if (requireCosign() && actor.role !== "ADMIN") {
      const approval = await prisma.conversionApproval.create({
        data: { applicationId, requestedById: actor.id, status: "PENDING" },
      });
      await writeAudit({
        actorId: actor.id, action: "admissions.conversion.approval.request",
        entityType: "ConversionApproval", entityId: approval.id,
        after: { applicationId },
      }).catch(() => undefined);
      return { ok: true, data: { pendingApproval: true, approvalId: approval.id } };
    }
    return await commitConversion(applicationId, opts, actor.id);
  } catch (err) { return fail(err); }
}

/** The transactional commit (also called after Registrar co-signature approval). */
export async function commitConversion(
  applicationId: string,
  opts: z.infer<typeof conversionOptionsSchema>,
  actorId: string,
): Promise<ActionResult<{ studentId: string; studentRecordId: string }>> {
  const prepared = await prepareConversion(applicationId, opts);
  if (!prepared.lrn) {
    return { ok: false, error: { code: "LRN_REQUIRED", status: 422, message: "Applicant has no LRN — provide lrnOverride at conversion." } };
  }
  const snapshot = await snapshotApplication(applicationId);
  const result = await prisma.$transaction(async (tx) => {
    // Re-validate inside tx (row-level freshness).
    const app = await tx.application.findUniqueOrThrow({ where: { id: applicationId }, include: { applicant: { include: { guardians: true } } } });
    if (app.status !== "OFFER_ACCEPTED") throw new Error(`Application status changed to ${app.status} — conversion aborted.`);
    const lrnConflict = await tx.student.findUnique({ where: { lrn: prepared.lrn! }, select: { id: true } });
    if (lrnConflict) {
      const e = new Error("LRN_CONFLICT");
      Object.assign(e, { code: "LRN_CONFLICT", status: 409 });
      throw e;
    }
    const student = await createStudentFromConversion(tx, actorId, {
      lrn: prepared.lrn!,
      firstName: prepared.firstName,
      middleName: prepared.middleName ?? undefined,
      lastName: prepared.lastName,
      suffix: prepared.suffix ?? undefined,
      email: prepared.email,
      phone: prepared.phone ?? undefined,
      address: prepared.address ?? undefined,
      dateOfBirth: new Date(prepared.dateOfBirth),
      gender: prepared.gender as "MALE" | "FEMALE" | "OTHER",
      program: prepared.program,
      curriculumVersion: prepared.curriculumVersion,
      yearLevel: prepared.yearLevel,
      status: prepared.status as "ACTIVE" | "INACTIVE",
      retentionClass: "ACADEMIC_CRITICAL",
      campusId: prepared.campusId,
      convertedFromApplicationId: applicationId,
    });
    // Phase 12: eager HealthRecord stub for new students (healthClearanceRequired defaults true).
    await tx.healthRecord.upsert({
      where: { studentId: student.id },
      update: {},
      create: { studentId: student.id },
    }).catch(() => undefined);
    const conversion = await tx.applicantConversion.create({
      data: {
        applicationId, studentId: student.id, convertedById: actorId,
        sourceApplicationSnapshotJson: snapshot as never,
      },
      select: { id: true },
    });
    await tx.applicant.update({ where: { id: app.applicantId }, data: { conversionStudentId: student.id } });
    await tx.application.update({ where: { id: applicationId }, data: { status: "CONVERTED" } });

    // Guardians → ParentGuardian + StudentGuardian (consent NOT assumed).
    for (const g of app.applicant.guardians) {
      const pg = await tx.parentGuardian.create({
        data: {
          firstName: g.firstName, lastName: g.lastName, relationship: g.relationship,
          email: g.email, phone: g.phone, address: g.address,
        },
        select: { id: true },
      });
      await tx.studentGuardian.create({
        data: {
          studentId: student.id, guardianId: pg.id, isPrimary: g.isPrimary,
          consentToShare: false, sharedResourcesJson: [] as never,
        },
      });
    }
    // Pre-approved scholarship grants migrate to the new student.
    await tx.scholarshipGrant.updateMany({
      where: { applicantId: app.applicantId, studentId: null },
      data: { studentId: student.id, applicantId: null },
    });
    // Pre-created transfer credits re-link to the new student.
    await tx.transferCredit.updateMany({
      where: { applicantId: app.applicantId, studentId: null },
      data: { studentId: student.id },
    });
    await writeAudit({
      actorId, action: "admissions.conversion.complete", entityType: "ApplicantConversion", entityId: conversion.id, tx,
      after: { applicationId, studentId: student.studentId, snapshot },
    });
    return student;
  }).catch((err) => { throw err; });

  // Post-commit: assessment for the linked term (best-effort; role-gated in Phase 8).
  const app2 = await prisma.application.findUniqueOrThrow({ where: { id: applicationId }, select: { cycle: { select: { termId: true } } } });
  if (app2.cycle.termId && prepared.status === "ACTIVE") {
    try {
      const { assessStudentTerm } = await import("@/lib/finance/actions");
      await assessStudentTerm(result.id, app2.cycle.termId, true);
    } catch {
      logger.info("post-conversion assessment deferred (role/term state)", { action: "admissions.conversion.complete" });
    }
  }
  // Phase 10 rule: the applicant's User account is created ONLY now (at conversion).
  const applicantRow = await prisma.applicant.findUniqueOrThrow({
    where: { id: (await prisma.application.findUniqueOrThrow({ where: { id: applicationId }, select: { applicantId: true } })).applicantId },
    select: { id: true, email: true, firstName: true, lastName: true, userId: true },
  });
  if (!applicantRow.userId) {
    const created = await prisma.user.create({
      data: {
        email: applicantRow.email,
        name: `${applicantRow.firstName} ${applicantRow.lastName}`,
        role: "STUDENT",
        linkedStudentId: result.id,
      },
      select: { id: true },
    }).catch(async () => {
      // Email collision with a pre-existing account: link instead of creating.
      const existing = await prisma.user.findUnique({ where: { email: applicantRow.email }, select: { id: true } });
      if (existing) await prisma.user.update({ where: { id: existing.id }, data: { linkedStudentId: result.id } });
      return existing;
    });
    if (created) {
      await prisma.applicant.update({ where: { id: applicantRow.id }, data: { userId: created.id } });
    }
  }
  await notifyApplicant(applicantRow.id, "application.converted", {
    title: "You are now a student",
    body: `Your student ID is ${result.studentId}. Log in at /login to continue (use password reset on first login). Set guardian sharing later in Settings (/my-settings).`,
  }).catch(() => undefined);
  revalidateTag("dashboard-stats", "max");
  revalidateTag("admissions-yield", "max");
  return { ok: true, data: { studentId: result.studentId, studentRecordId: result.id } };
}

export async function approveConversion(approvalId: string, approve: boolean): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("REGISTRAR");
    const approval = await prisma.conversionApproval.findUniqueOrThrow({ where: { id: approvalId } });
    if (approval.status !== "PENDING") {
      return { ok: false, error: { code: "ALREADY_DECIDED", status: 409, message: "Approval already decided." } };
    }
    await prisma.conversionApproval.update({
      where: { id: approvalId },
      data: { status: approve ? "APPROVED" : "REJECTED", approvedById: actor.id, approvedAt: new Date() },
    });
    await writeAudit({
      actorId: actor.id, action: "admissions.conversion.approval.approve",
      entityType: "ConversionApproval", entityId: approvalId,
      after: { applicationId: approval.applicationId, approved: approve },
    }).catch(() => undefined);
    if (approve) {
      const res = await commitConversion(approval.applicationId, {}, actor.id);
      if (!res.ok) return res as never;
    }
    return { ok: true, data: { id: approvalId } };
  } catch (err) { return fail(err); }
}

export async function convertBatch(filter: { cycleId: string; program?: string }): Promise<ActionResult<{ converted: number; failed: number; results: { applicationId: string; ok: boolean; error?: string }[] }>> {
  try {
    const actor = await requireRole("ADMIN");
    const apps = await prisma.application.findMany({
      where: { cycleId: filter.cycleId, status: "OFFER_ACCEPTED", ...(filter.program ? { program: filter.program } : {}) },
      select: { id: true },
      take: 500,
    });
    const results: { applicationId: string; ok: boolean; error?: string }[] = [];
    for (const a of apps) {
      const r = await commitConversion(a.id, {}, actor.id).catch((e) => ({ ok: false as const, error: { message: e instanceof Error ? e.message : "failed" } }));
      results.push(r.ok ? { applicationId: a.id, ok: true } : { applicationId: a.id, ok: false, error: (r as { error: { message: string } }).error.message });
    }
    await writeAudit({
      actorId: actor.id, action: "admissions.conversion.batch", entityType: "Application", entityId: null,
      after: { filter, converted: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length },
    }).catch(() => undefined);
    return { ok: true, data: { converted: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results } };
  } catch (err) { return fail(err); }
}

/**
 * Reverse a conversion. ONLY when the student has no enrollments, payments,
 * generated documents, or generated IDs. No override flag exists (spec rule) —
 * resetting an established student is a Phase 2 soft-delete/archive concern.
 */
export async function reverseConversion(conversionId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { reason: r } = reasonSchema.parse({ reason });
    const actor = await requireRole("ADMIN");
    const conversion = await prisma.applicantConversion.findUniqueOrThrow({ where: { id: conversionId } });
    if (conversion.reversedAt) {
      return { ok: false, error: { code: "ALREADY_REVERSED", status: 409, message: "Conversion already reversed." } };
    }
    const [enrollments, payments, documents, ids] = await Promise.all([
      prisma.enrollment.count({ where: { studentId: conversion.studentId } }),
      prisma.payment.count({ where: { studentId: conversion.studentId } }),
      prisma.generatedDocument.count({ where: { studentId: conversion.studentId } }),
      prisma.generatedId.count({ where: { studentId: conversion.studentId, revokedAt: null } }),
    ]);
    const blockers = [
      enrollments ? `${enrollments} enrollment(s)` : null,
      payments ? `${payments} payment(s)` : null,
      documents ? `${documents} document(s)` : null,
      ids ? `${ids} active ID(s)` : null,
    ].filter(Boolean);
    if (blockers.length) {
      return { ok: false, error: { code: "CONVERSION_LOCKED", status: 409, message: `Conversion cannot be reversed — student has ${blockers.join(", ")}.` } };
    }
    await prisma.$transaction(async (tx) => {
      await tx.student.update({
        where: { id: conversion.studentId },
        data: { status: "INACTIVE", reverseConversionPending: true },
      });
      const app = await tx.application.findUniqueOrThrow({ where: { id: conversion.applicationId }, select: { applicantId: true } });
      await tx.applicant.update({ where: { id: app.applicantId }, data: { conversionStudentId: null } });
      await tx.application.update({ where: { id: conversion.applicationId }, data: { status: "OFFER_ACCEPTED" } });
      await tx.applicantConversion.update({ where: { id: conversionId }, data: { reversedAt: new Date(), reverseReason: r } });
      await writeAudit({
        actorId: actor.id, action: "admissions.conversion.reverse", entityType: "ApplicantConversion", entityId: conversionId, tx,
        after: { reason: r, studentId: conversion.studentId, snapshot: conversion.sourceApplicationSnapshotJson },
      });
    });
    return { ok: true, data: { id: conversionId } };
  } catch (err) { return fail(err); }
}

/** Applicant-facing: provisional ID eligibility signal (ID generation itself is Phase 4). */
export async function provisionalIdEligibility(token: string): Promise<ActionResult<{ eligible: boolean; reason: string }>> {
  try {
    const applicant = await getApplicantByToken(token);
    if (!applicant) return { ok: false, error: { code: "UNAUTHORIZED", status: 401, message: "Invalid link." } };
    const offer = await prisma.offer.findFirst({
      where: { application: { applicantId: applicant.id } },
      include: { application: { select: { status: true } } },
    });
    const reservationPaid = !!offer?.reservationPaidAt || !!(await prisma.payment.findFirst({
      where: { applicantId: applicant.id, method: "RESERVATION_FEE", voidedAt: null },
      select: { id: true },
    }).catch(() => null));
    const eligible = offer?.application.status === "OFFER_ACCEPTED" && reservationPaid;
    return { ok: true, data: { eligible, reason: eligible ? "Accepted with reservation paid — provisional ID may be issued." : "Requires OFFER_ACCEPTED status and reservation fee payment." } };
  } catch (err) { return fail(err); }
}
