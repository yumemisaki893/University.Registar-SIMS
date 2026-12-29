"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { ceStudentCreateSchema, ceStudentUpdateSchema, prcLicenseUpdateSchema } from "@/lib/continuing/schemas";
import { CE_ADMIN_ROLES, nextSequence, pad5, type ActionResult } from "@/lib/continuing/shared";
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

/**
 * Register a non-degree CE student. Staff (ADMIN/CE_ADMINISTRATOR) or public
 * self-registration (no session): public registrations are audited with
 * actorId=null + actorKind PUBLIC and the account stays unverified until the
 * learner signs in / staff links a user. CE students are NOT Student rows.
 */
export async function registerCEStudent(input: unknown): Promise<ActionResult<{ id: string; ceStudentNumber: string }>> {
  try {
    const data = ceStudentCreateSchema.parse(input);
    const actor = await requireUser().catch(() => null);
    if (actor && !CE_ADMIN_ROLES.includes(actor.role as never)) {
      throw new ForbiddenError("Only CE administrators may register students on behalf of others.");
    }
    const year = new Date().getFullYear();
    const result = await prisma.$transaction(async (tx) => {
      const clash = await tx.continuingEducationStudent.findUnique({ where: { email: data.email }, select: { id: true } }).catch(() => null);
      if (clash) throw coded("EMAIL_TAKEN", 409, "A CE student with this email already exists.");
      const seq = await nextSequence(tx, `ce-student-${year}`);
      const ceStudentNumber = `CE-${year}-${pad5(seq)}`;
      const existingUser = await tx.user.findUnique({ where: { email: data.email }, select: { id: true } }).catch(() => null);
      const row = await tx.continuingEducationStudent.create({
        data: {
          ceStudentNumber,
          userId: existingUser?.id ?? null,
          email: data.email,
          firstName: data.firstName,
          middleName: data.middleName ?? null,
          lastName: data.lastName,
          suffix: data.suffix ?? null,
          phone: data.phone ?? null,
          dateOfBirth: data.dateOfBirth ?? null,
          address: data.address ?? null,
          city: data.city ?? null,
          province: data.province ?? null,
          region: data.region ?? null,
          nationality: data.nationality,
          employer: data.employer ?? null,
          jobTitle: data.jobTitle ?? null,
          prcLicenseNumber: data.prcLicenseNumber ?? null,
          prcLicenseType: data.prcLicenseType ?? null,
          prcLicenseExpiresAt: data.prcLicenseExpiresAt ?? null,
        },
        select: { id: true, ceStudentNumber: true },
      });
      await writeAudit({
        actorId: actor?.id ?? null,
        action: "ce.student.register",
        entityType: "ContinuingEducationStudent",
        entityId: row.id,
        tx,
        after: { ceStudentNumber, email: data.email, actorKind: actor ? "STAFF" : "PUBLIC" },
      });
      return row;
    });
    revalidateTag("ce-students", "max");
    if (!actor) {
      await notifyAdmins({ type: "ce.student.registered", title: "New CE student registration", body: `${data.firstName} ${data.lastName} self-registered (${result.ceStudentNumber}).`, linkUrl: "/ce/students" }).catch(() => undefined);
    }
    return { ok: true, data: result };
  } catch (err) { return fail(err); }
}

async function assertCEStudentSelfOrAdmin(ceStudentId: string): Promise<{ id: string; role: string }> {
  const actor = await requireUser();
  if ((CE_ADMIN_ROLES as readonly string[]).includes(actor.role)) return actor;
  const row = await prisma.continuingEducationStudent.findUnique({ where: { id: ceStudentId }, select: { userId: true } });
  if (!row || row.userId !== actor.id) throw new ForbiddenError("You may only edit your own CE student record.");
  return actor;
}

export async function updateCEStudent(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = ceStudentUpdateSchema.parse(input);
    await assertCEStudentSelfOrAdmin(id);
    const row = await withAudit(
      { action: "ce.student.update", entityType: "ContinuingEducationStudent", roles: ["ADMIN", "CE_ADMINISTRATOR", "STUDENT"] },
      async (tx) => {
        const updated = await tx.continuingEducationStudent.update({
          where: { id },
          data: {
            ...(data.firstName !== undefined ? { firstName: data.firstName } : {}),
            ...(data.middleName !== undefined ? { middleName: data.middleName } : {}),
            ...(data.lastName !== undefined ? { lastName: data.lastName } : {}),
            ...(data.suffix !== undefined ? { suffix: data.suffix } : {}),
            ...(data.phone !== undefined ? { phone: data.phone } : {}),
            ...(data.dateOfBirth !== undefined ? { dateOfBirth: data.dateOfBirth } : {}),
            ...(data.address !== undefined ? { address: data.address } : {}),
            ...(data.city !== undefined ? { city: data.city } : {}),
            ...(data.province !== undefined ? { province: data.province } : {}),
            ...(data.region !== undefined ? { region: data.region } : {}),
            ...(data.employer !== undefined ? { employer: data.employer } : {}),
            ...(data.jobTitle !== undefined ? { jobTitle: data.jobTitle } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    revalidateTag("ce-students", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updatePRCLicense(ceStudentId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = prcLicenseUpdateSchema.parse(input);
    await assertCEStudentSelfOrAdmin(ceStudentId);
    const row = await withAudit(
      { action: "ce.student.prc.update", entityType: "ContinuingEducationStudent", roles: ["ADMIN", "CE_ADMINISTRATOR", "STUDENT"] },
      async (tx) => {
        const updated = await tx.continuingEducationStudent.update({
          where: { id: ceStudentId },
          data: { prcLicenseNumber: data.number, prcLicenseType: data.type, prcLicenseExpiresAt: data.expiresAt ?? null },
          select: { id: true },
        });
        return { entityId: ceStudentId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/**
 * Link a CE student to a degree Student (dual-enrolled learner). The degree
 * Student remains authoritative for degree records; the CE record stays the
 * CPE/CPD identity. Linking is recorded on the next CPE enrollments via
 * CPEEnrollment.studentId.
 */
export async function linkCEStudentToDegreeStudent(ceStudentId: string, studentId: string): Promise<ActionResult<{ id: string; studentId: string; linkedEnrollments: number }>> {
  try {
    await requireRole(...CE_ADMIN_ROLES);
    const row = await withAudit(
      { action: "ce.student.link", entityType: "ContinuingEducationStudent", roles: [...CE_ADMIN_ROLES] },
      async (tx) => {
        const ce = await tx.continuingEducationStudent.findUniqueOrThrow({ where: { id: ceStudentId } });
        await tx.student.findUniqueOrThrow({ where: { id: studentId } });
        const updated = await tx.cPEEnrollment.updateMany({
          where: { ceStudentId, studentId: null },
          data: { studentId },
        });
        return { entityId: ceStudentId, value: { id: ce.id, studentId, linkedEnrollments: updated.count } };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/** Resolve the signed-in user's CE student record (direct user link, or via a dual-enrolled degree Student). */
export async function resolveMyCEStudent(): Promise<{ id: string; ceStudentNumber: string } | null> {
  const actor = await requireUser();
  const direct = await prisma.continuingEducationStudent.findFirst({
    where: { userId: actor.id },
    select: { id: true, ceStudentNumber: true },
  }).catch(() => null);
  if (direct) return direct;
  const student = await prisma.student.findFirst({
    where: { linkedUser: { id: actor.id } },
    select: { id: true },
  }).catch(() => null);
  if (!student) return null;
  const enrollment = await prisma.cPEEnrollment.findFirst({
    where: { studentId: student.id },
    select: { ceStudent: { select: { id: true, ceStudentNumber: true } } },
  }).catch(() => null);
  return enrollment?.ceStudent ?? null;
}

export async function getCEStudentPortal(ceStudentId: string): Promise<Record<string, unknown>> {
  const actor = await requireUser();
  const row = await prisma.continuingEducationStudent.findUniqueOrThrow({ where: { id: ceStudentId } });
  const isSelf = row.userId === actor.id;
  if (!isSelf && !(CE_ADMIN_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("CE student portal is self-service.");
  const [enrollments, cpdAgg, certificates, upcoming] = await Promise.all([
    prisma.cPEEnrollment.findMany({
      where: { ceStudentId },
      include: { offering: { include: { program: { select: { title: true, code: true, cpdUnits: true } } } } },
      orderBy: { enrolledAt: "desc" },
      take: 100,
    }),
    prisma.cPDRecord.aggregate({ where: { ceStudentId, verified: true }, _sum: { units: true } }).catch(() => null),
    prisma.cPDCertificate.findMany({ where: { ceStudentId }, orderBy: { issuedAt: "desc" }, take: 50 }),
    prisma.cPEOffering.findMany({
      where: {
        status: "OPEN",
        ...(row.prcLicenseType ? { program: { prcProfession: { contains: row.prcLicenseType } } } : {}),
      },
      include: { program: { select: { title: true, cpdUnits: true } } },
      take: 20,
    }).catch(() => []),
  ]);
  return {
    student: row,
    enrollments,
    cpdUnitsVerified: Number(cpdAgg?._sum?.units ?? 0),
    certificates,
    upcomingOfferings: upcoming,
  };
}
