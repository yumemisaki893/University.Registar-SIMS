"use server";

import { z } from "zod";
import { revalidateTag } from "next/cache";
import { put } from "@vercel/blob";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";

/** Phase 5: 22-char URL-safe public verification token (16 random bytes, base64url). */
const newPublicVerifyToken = () => randomBytes(16).toString("base64url");
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { nextStudentId } from "@/lib/sis/studentId";
import {
  correctIdentifierSchema,
  studentCreateSchema,
  studentSearchSchema,
  studentUpdateSchema,
  type StudentCreateInput,
} from "@/lib/sis/schemas";
import type { Prisma } from "@/generated/prisma/client";
// Phase 15: read-access logging + scoped access. Dynamic imports inside handlers
// are avoided; these are server-only modules safe to import here.
import { logReadAccess } from "@/lib/governance/read-log";
import { enforceAccessLimit } from "@/lib/governance/rate-limits";
import { accessibleDepartmentIds, assertCampusAccess, assertDepartmentAccess } from "@/lib/governance/scope";
import { DepartmentAccessDeniedError } from "@/lib/governance/errors";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): { ok: false; error: { code: string; status: number; message: string } } {
  if (err && typeof err === "object" && "code" in err && "status" in err && typeof (err as { code: unknown }).code === "string") {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  return toActionError(err);
}

// Next 16: two-arg revalidateTag (single-arg form is deprecated).
const invalidateStats = () => {
  revalidateTag("dashboard-stats", "max");
  revalidateTag("enrollment-summary", "max");
};

const studentSnapshot = {
  id: true, studentId: true, lrn: true, firstName: true, lastName: true, email: true,
  status: true, retentionClass: true, softDeleted: true, deletedAt: true, archived: true, photoUrl: true,
} satisfies Prisma.StudentSelect;

/** Serializes a Student row into a plain JSON-safe DTO for Server Action returns. */
function toStudentDto(row: Record<string, unknown>) {
  return JSON.parse(JSON.stringify(row)) as Record<string, unknown>;
}

async function assertIdentifiersFree(
  tx: Prisma.TransactionClient,
  opts: { lrn?: string; email?: string; studentId?: string; excludeId?: string },
) {
  const conflict = await tx.student.findFirst({
    where: {
      ...(opts.excludeId ? { id: { not: opts.excludeId } } : {}),
      OR: [
        ...(opts.lrn ? [{ lrn: opts.lrn }] : []),
        ...(opts.email ? [{ email: opts.email }] : []),
        ...(opts.studentId ? [{ studentId: opts.studentId }] : []),
      ],
    },
    select: { id: true, lrn: true, email: true, studentId: true },
  });
  if (!conflict) return;
  if (opts.lrn && conflict.lrn === opts.lrn) throw new Error(`LRN already exists: ${opts.lrn}`);
  if (opts.email && conflict.email === opts.email) throw new Error(`Email already exists: ${opts.email}`);
  if (opts.studentId && conflict.studentId === opts.studentId) throw new Error(`Student ID already exists: ${opts.studentId}`);
  throw new Error("A student with the same identifier already exists.");
}

export async function createStudent(input: StudentCreateInput): Promise<ActionResult<{ id: string; studentId: string }>> {
  try {
    const data = studentCreateSchema.parse(input);
    const result = await withAudit(
      { action: "student.create", entityType: "Student", roles: ["ADMIN", "REGISTRAR"] },
      async (tx, actor) => {
        await assertIdentifiersFree(tx, { lrn: data.lrn, email: data.email });
        const studentId = await nextStudentId(tx, new Date().getFullYear());
        const row = await tx.student.create({
          data: { ...data, studentId, publicVerifyToken: newPublicVerifyToken(), createdById: actor.id },
          select: { id: true, studentId: true },
        });
        return { entityId: row.id, value: row };
      },
    );
    invalidateStats();
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function updateStudent(id: string, input: unknown): Promise<ActionResult<Record<string, unknown>>> {
  try {
    const data = studentUpdateSchema.parse(input);
    const existing = await prisma.student.findUnique({ where: { id }, select: studentSnapshot });
    if (!existing) throw new Error("Student not found.");
    if (existing.archived) throw new Error("Archived students cannot be edited.");
    if (data.lrn !== undefined && data.lrn !== existing.lrn) {
      throw new Error("LRN is immutable. Use the identifier correction flow (Admin only).");
    }
    if (data.studentId !== undefined && data.studentId !== existing.studentId) {
      throw new Error("Student ID is immutable. Use the identifier correction flow (Admin only).");
    }
    const { studentId: _sid, lrn: _lrn, ...patch } = data;
    const updated = await withAudit(
      {
        action: "student.update",
        entityType: "Student",
        roles: ["ADMIN", "REGISTRAR"],
        loadBefore: async () => existing,
      },
      async (tx, actor) => {
        if (patch.email && patch.email !== existing.email) {
          await assertIdentifiersFree(tx, { email: patch.email, excludeId: id });
        }
        const row = await tx.student.update({
          where: { id },
          data: { ...patch, updatedById: actor.id },
          select: studentSnapshot,
        });
        return { entityId: id, value: row };
      },
    );
    invalidateStats();
    return { ok: true, data: toStudentDto(updated) };
  } catch (err) {
    return fail(err);
  }
}

export async function correctStudentIdentifier(
  id: string,
  input: unknown,
): Promise<ActionResult<Record<string, unknown>>> {
  try {
    const data = correctIdentifierSchema.parse(input);
    const before = await prisma.student.findUnique({
      where: { id },
      select: { id: true, studentId: true, lrn: true },
    });
    if (!before) throw new Error("Student not found.");
    const corrected = await withAudit(
      {
        action: "student.identifier.correct",
        entityType: "Student",
        roles: ["ADMIN"],
        loadBefore: async () => ({ ...before, reason: data.reason }),
      },
      async (tx, actor) => {
        await assertIdentifiersFree(tx, { lrn: data.lrn, studentId: data.studentId, excludeId: id });
        const row = await tx.student.update({
          where: { id },
          data: {
            ...(data.lrn ? { lrn: data.lrn } : {}),
            ...(data.studentId ? { studentId: data.studentId } : {}),
            updatedById: actor.id,
          },
          select: studentSnapshot,
        });
        return { entityId: id, value: row };
      },
    );
    invalidateStats();
    return { ok: true, data: toStudentDto(corrected) };
  } catch (err) {
    return fail(err);
  }
}

export async function softDeleteStudent(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const before = await prisma.student.findUnique({ where: { id }, select: studentSnapshot });
    if (!before) throw new Error("Student not found.");
    await withAudit(
      { action: "student.delete", entityType: "Student", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx, actor) => {
        const row = await tx.student.findUniqueOrThrow({ where: { id }, select: { retentionClass: true, softDeleted: true } });
        if (row.retentionClass === "TRANSCRIPT_DIPLOMA") {
          throw new Error("Students with TRANSCRIPT_DIPLOMA retention cannot be soft-deleted.");
        }
        if (row.softDeleted) throw new Error("Student is already deleted.");
        const updated = await tx.student.update({
          where: { id },
          data: { softDeleted: true, deletedAt: new Date(), updatedById: actor.id },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    invalidateStats();
    return { ok: true, data: { id } };
  } catch (err) {
    return fail(err);
  }
}

export async function archiveStudent(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const before = await prisma.student.findUnique({ where: { id }, select: studentSnapshot });
    if (!before) throw new Error("Student not found.");
    await withAudit(
      { action: "student.archive", entityType: "Student", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx, actor) => {
        const updated = await tx.student.update({
          where: { id },
          data: { archived: true, updatedById: actor.id },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    invalidateStats();
    return { ok: true, data: { id } };
  } catch (err) {
    return fail(err);
  }
}

export async function getStudent(id: string): Promise<ActionResult<Record<string, unknown>>> {
  try {
    const actor = await requireUser();
    const row = await prisma.student.findUnique({
      where: { id },
      include: { photos: { orderBy: { createdAt: "desc" }, take: 1 } },
    });
    if (!row) throw new Error("Student not found.");
    const isSelf = actor.role === "STUDENT" && (await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } }))?.linkedStudentId === id;
    if (actor.role === "STUDENT" && !isSelf) {
      throw new ForbiddenError("Students may only view their own record.");
    }
    if (!isSelf) {
      // Phase 15: department/campus scope + mandatory read log (ADMIN included).
      try {
        await assertDepartmentAccess(actor, row.departmentId);
        await assertCampusAccess(actor, row.campusId);
      } catch (err) {
        if (err instanceof DepartmentAccessDeniedError) {
          await logReadAccess({ actorId: actor.id, actorRole: actor.role, action: "student.view", entityType: "Student", entityId: id, entityOwnerId: id, departmentId: row.departmentId, campusId: row.campusId, outcome: "DENIED", reason: "Department scope" });
        }
        throw err;
      }
      await enforceAccessLimit(actor, "student.view", { departmentId: row.departmentId, campusId: row.campusId });
      await logReadAccess({ actorId: actor.id, actorRole: actor.role, action: "student.view", entityType: "Student", entityId: id, entityOwnerId: id, departmentId: row.departmentId, campusId: row.campusId, outcome: "ALLOWED" });
    }
    return { ok: true, data: toStudentDto(row) };
  } catch (err) {
    return fail(err);
  }
}

export type StudentSearchResult = {
  rows: Record<string, unknown>[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export async function searchStudents(input: unknown): Promise<ActionResult<StudentSearchResult>> {
  try {
    const actor = await requireRole("ADMIN", "REGISTRAR", "REGISTRAR_DIRECTOR", "DEPARTMENT_REGISTRAR", "DEPARTMENT_ADMIN");
    const { q, program, yearLevel, status, page, pageSize } = studentSearchSchema.parse(input ?? {});
    // Phase 15: scoped roles only see their department's students (legacy null-department rows: global roles only).
    const deptScope = ["DEPARTMENT_REGISTRAR", "DEPARTMENT_ADMIN"].includes(actor.role) ? await accessibleDepartmentIds(actor) : null;
    const { campusWhereFilter } = await import("@/lib/campus/scope");
    const where: Prisma.StudentWhereInput = {
      softDeleted: false,
      ...(deptScope ? { departmentId: { in: [...deptScope] } } : {}),
      ...(await campusWhereFilter()) as Prisma.StudentWhereInput,
      ...(program ? { program: { contains: program, mode: "insensitive" as const } } : {}),
      ...(yearLevel ? { yearLevel } : {}),
      ...(status ? { status } : {}),
      ...(q
        ? {
            OR: [
              { studentId: { contains: q, mode: "insensitive" as const } },
              { lrn: { contains: q, mode: "insensitive" as const } },
              { email: { contains: q, mode: "insensitive" as const } },
              { firstName: { contains: q, mode: "insensitive" as const } },
              { lastName: { contains: q, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      prisma.student.count({ where }),
      prisma.student.findMany({
        where,
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true, studentId: true, lrn: true, firstName: true, middleName: true, lastName: true,
          suffix: true, email: true, program: true, yearLevel: true, status: true, photoUrl: true, archived: true, publicVerifyToken: true,
        },
      }),
    ]);
    return {
      ok: true,
      data: {
        rows: rows.map((r) => toStudentDto(r)),
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  } catch (err) {
    return fail(err);
  }
}

import { PHOTO_MAX_BYTES } from "@/lib/sis/schemas";

const PHOTO_MIME = ["image/jpeg", "image/png"] as const;

export async function uploadStudentPhoto(
  studentId: string,
  file: File,
): Promise<ActionResult<{ photoUrl: string }>> {
  try {
    if (!PHOTO_MIME.includes(file.type as (typeof PHOTO_MIME)[number])) {
      throw new Error("Photo must be JPEG or PNG.");
    }
    if (file.size > PHOTO_MAX_BYTES) throw new Error("Photo must be at most 2 MB.");

    const before = await prisma.student.findUnique({
      where: { id: studentId },
      select: { id: true, photoUrl: true },
    });
    if (!before) throw new Error("Student not found.");

    // Upload first (blob writes can't join the DB tx; a failed tx may orphan a blob — acceptable, noted in PHASE2_SIS.md).
    const ext = file.type === "image/png" ? "png" : "jpg";
    const blob = await put(`students/${studentId}/photo-${Date.now()}.${ext}`, file, {
      access: "public",
      contentType: file.type,
    });

    const result = await withAudit(
      {
        action: "student.photo.update",
        entityType: "Student",
        roles: ["ADMIN", "REGISTRAR"],
        loadBefore: async () => before,
      },
      async (tx, actor) => {
        await tx.studentPhoto.create({
          data: { studentId, blobUrl: blob.url, contentType: file.type, size: file.size, createdById: actor.id },
        });
        await tx.student.update({ where: { id: studentId }, data: { photoUrl: blob.url, updatedById: actor.id } });
        return { entityId: studentId, value: { photoUrl: blob.url } };
      },
    );
    invalidateStats();
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export type ImportSummary = { created: number; studentIds: string[] };

export async function importStudents(rows: unknown): Promise<ActionResult<ImportSummary>> {
  try {
    const actor = await requireRole("ADMIN", "REGISTRAR");
    if (!Array.isArray(rows)) throw new Error("Expected an array of rows.");
    if (rows.length === 0) throw new Error("No rows to import.");
    if (rows.length > 5000) throw new Error("Import is capped at 5,000 rows.");

    const parsed = rows.map((r, i) => {
      const res = studentCreateSchema.safeParse(r);
      if (!res.success) {
        throw new Error(`Row ${i + 1}: ${res.error.issues[0]?.message ?? "Invalid row."}`);
      }
      return res.data;
    });

    const seen = new Set<string>();
    for (const [i, row] of parsed.entries()) {
      if (seen.has(row.lrn)) throw new Error(`Row ${i + 1}: duplicate LRN in file (${row.lrn}). Whole batch rejected.`);
      seen.add(row.lrn);
    }
    const existing = await prisma.student.findMany({
      where: { OR: [{ lrn: { in: [...seen] } }, { email: { in: parsed.map((r) => r.email) } }] },
      select: { lrn: true, email: true },
    });
    if (existing.length > 0) {
      throw new Error(`Duplicate in database: ${existing[0]?.lrn ?? existing[0]?.email}. Whole batch rejected.`);
    }

    const summary = await withAudit<ImportSummary>(
      {
        action: "student.import",
        entityType: "Student",
        roles: ["ADMIN", "REGISTRAR"],
        loadBefore: async () => ({ rowCount: parsed.length }),
        loadAfter: async (_tx, _actor, value) => value,
      },
      async (tx, actor2) => {
        const studentIds: string[] = [];
        for (const row of parsed) {
          const studentId = await nextStudentId(tx, new Date().getFullYear());
          const created = await tx.student.create({
            data: { ...row, studentId, publicVerifyToken: newPublicVerifyToken(), createdById: actor2.id },
            select: { id: true, studentId: true },
          });
          studentIds.push(created.studentId);
          await writeAudit({
            actorId: actor2.id,
            action: "student.create",
            entityType: "Student",
            entityId: created.id,
            after: { studentId: created.studentId, lrn: row.lrn, email: row.email },
            tx,
          });
        }
        void actor;
        return { entityId: null, value: { created: parsed.length, studentIds } };
      },
    );
    invalidateStats();
    return { ok: true, data: summary };
  } catch (err) {
    return fail(err);
  }
}

class ErasureBlockedError extends Error {
  readonly code = "ERASURE_BLOCKED" as const;
  constructor(message: string) {
    super(message);
    this.name = "ErasureBlockedError";
  }
}

/** References that legally block erasure of a student record. */
export async function erasureBlockers(studentId: string): Promise<string[]> {
  const [student, generatedIds, enrollments, auditRows] = await Promise.all([
    prisma.student.findUnique({ where: { id: studentId }, select: { retentionClass: true } }),
    prisma.generatedId.count({ where: { studentId } }),
    prisma.enrollment.count({ where: { studentId } }),
    prisma.auditLog.count({ where: { entityId: studentId } }),
  ]);
  const blockers: string[] = [];
  if (!student) blockers.push("Student not found.");
  else if (student.retentionClass !== "NON_CRITICAL") {
    blockers.push(`retentionClass is ${student.retentionClass} (erasure requires NON_CRITICAL).`);
  }
  if (generatedIds > 0) blockers.push(`${generatedIds} GeneratedId record(s) exist.`);
  if (enrollments > 0) blockers.push(`${enrollments} Enrollment record(s) exist.`);
  if (auditRows > 0) blockers.push(`${auditRows} AuditLog row(s) reference this student.`);
  return blockers;
}

/**
 * Hard erasure — Admin only, NON_CRITICAL students with zero references only.
 * Full before-snapshot is written to AuditLog (`student.erase`) in the same tx.
 */
export async function hardDeleteNonCriticalStudent(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const student = await prisma.student.findUnique({ where: { id } });
    if (!student) throw new Error("Student not found.");
    const blockers = await erasureBlockers(id);
    if (blockers.length > 0) {
      throw new ErasureBlockedError(`Erasure blocked: ${blockers.join(" ")}`);
    }
    await withAudit(
      { action: "student.erase", entityType: "Student", roles: ["ADMIN"] },
      async (tx) => {
        await tx.student.delete({ where: { id } });
        return { entityId: id, value: { id, erased: true } };
      },
    );
    invalidateStats();
    return { ok: true, data: { id } };
  } catch (err) {
    if (err instanceof ErasureBlockedError) {
      return { ok: false, error: { code: "ERASURE_BLOCKED", status: 409, message: err.message } };
    }
    return fail(err);
  }
}

/**
 * Phase 10 conversion entry point (spec deliverable 16): the ONLY path by
 * which an Applicant becomes a Student. Runs inside the caller's transaction
 * (conversion) so student creation, conversion row, and audit commit atomically.
 * Validates identifiers via the same assertIdentifiersFree used by createStudent
 * and allocates the studentId via StudentIdCounter. Writes BOTH the standard
 * `student.create` audit row and lets the caller add its conversion audit —
 * Phase 2 validation remains the single source of truth; admissions never
 * writes to Student directly.
 */
export async function createStudentFromConversion(
  tx: Prisma.TransactionClient,
  actorId: string,
  data: StudentCreateInput & { campusId?: string | null; convertedFromApplicationId: string },
): Promise<{ id: string; studentId: string }> {
  const parsed = studentCreateSchema.parse(data);
  await assertIdentifiersFree(tx, { lrn: parsed.lrn, email: parsed.email });
  const studentId = await nextStudentId(tx, new Date().getFullYear());
  const row = await tx.student.create({
    data: {
      ...parsed,
      campusId: data.campusId ?? null,
      convertedFromApplicationId: data.convertedFromApplicationId,
      studentId,
      publicVerifyToken: newPublicVerifyToken(),
      createdById: actorId,
    },
    select: { id: true, studentId: true },
  });
  await writeAudit({
    actorId,
    action: "student.create",
    entityType: "Student",
    entityId: row.id,
    tx,
    after: { ...row, via: "admissions.conversion", applicationId: data.convertedFromApplicationId },
  });
  return row;
}
