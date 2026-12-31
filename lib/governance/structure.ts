"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { collegeCreateSchema, programCreateSchema, subDepartmentCreateSchema } from "@/lib/governance/schemas";
import { subjectCreateSchema } from "@/lib/enrollment/schemas";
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

// SENIOR_ADMIN has the sole privilege to add/remove campuses, departments,
// programs (courses) and subjects. Every action is audited and gated on
// SENIOR_ADMIN inside withAudit.
const STRUCTURE_ROLES = ["SENIOR_ADMIN"] as const;
const campusSchema = z.object({
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
  address: z.string().trim().optional(),
  city: z.string().trim().optional(),
  province: z.string().trim().optional(),
  region: z.string().trim().min(1),
  contactEmail: z.email().optional(),
  contactPhone: z.string().trim().optional(),
  isMain: z.boolean().default(false),
});

// ---------- Campuses ----------

export async function createCampusSenior(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = campusSchema.parse(input);
    const result = await withAudit(
      { action: "campus.create", entityType: "InstitutionCampus", roles: [...STRUCTURE_ROLES] },
      async (tx) => {
        if (data.isMain) await tx.institutionCampus.updateMany({ where: { isMain: true }, data: { isMain: false } });
        const row = await tx.institutionCampus.create({ data });
        return { entityId: row.id, value: { id: row.id } };
      },
    );
    return { ok: true, data: result };
  } catch (err) { return fail(err); }
}

export async function deactivateCampus(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "campus.deactivate", entityType: "InstitutionCampus", roles: [...STRUCTURE_ROLES] },
      async (tx) => {
        const updated = await tx.institutionCampus.update({ where: { id }, data: { isActive: false }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function reactivateCampus(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "campus.reactivate", entityType: "InstitutionCampus", roles: [...STRUCTURE_ROLES] },
      async (tx) => {
        const updated = await tx.institutionCampus.update({ where: { id }, data: { isActive: true }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

// ---------- Departments / Colleges ----------

export async function createDepartment(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = collegeCreateSchema.parse(input);
    const row = await withAudit(
      { action: "governance.college.create", entityType: "Department", roles: [...STRUCTURE_ROLES], campusId: data.campusId, contextJson: { reason: data.reason, code: data.code } },
      async (tx) => {
        const clash = await tx.department.findUnique({ where: { code: data.code }, select: { id: true } }).catch(() => null);
        if (clash) throw coded("CODE_EXISTS", 409, `Department code ${data.code} already exists.`);
        const created = await tx.department.create({
          data: {
            code: data.code, name: data.name, shortName: data.shortName ?? null,
            type: "COLLEGE", parentId: null, campusId: data.campusId,
            contactEmail: data.contactEmail ?? null, contactPhone: data.contactPhone ?? null,
            officeLocation: data.officeLocation ?? null, headId: data.headId ?? null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("governance-colleges", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function createSubDepartment(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = subDepartmentCreateSchema.parse(input);
    const row = await withAudit(
      { action: "governance.department.create", entityType: "Department", roles: [...STRUCTURE_ROLES], campusId: data.campusId, contextJson: { reason: data.reason, code: data.code } },
      async (tx) => {
        const clash = await tx.department.findUnique({ where: { code: data.code }, select: { id: true } }).catch(() => null);
        if (clash) throw coded("CODE_EXISTS", 409, `Department code ${data.code} already exists.`);
        const parent = await tx.department.findUniqueOrThrow({ where: { id: data.parentCollegeId } });
        const created = await tx.department.create({
          data: {
            code: data.code, name: data.name, shortName: data.shortName ?? null,
            type: "DEPARTMENT", parentId: parent.id, campusId: parent.campusId,
            contactEmail: data.contactEmail ?? null, contactPhone: data.contactPhone ?? null,
            officeLocation: data.officeLocation ?? null, headId: data.headId ?? null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("governance-colleges", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function deactivateDepartment(id: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(5) }).parse({ reason });
    const row = await withAudit(
      { action: "governance.college.deactivate", entityType: "Department", roles: [...STRUCTURE_ROLES], departmentId: id, contextJson: { reason: parsed.reason } },
      async (tx) => {
        const updated = await tx.department.update({ where: { id }, data: { isActive: false }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    revalidateTag("governance-colleges", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function reactivateDepartment(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "governance.college.reactivate", entityType: "Department", roles: [...STRUCTURE_ROLES], departmentId: id },
      async (tx) => {
        const updated = await tx.department.update({ where: { id }, data: { isActive: true }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    revalidateTag("governance-colleges", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

// ---------- Programs (degree programs / courses of study) ----------

export async function createProgramSenior(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = programCreateSchema.parse(input);
    const row = await withAudit(
      { action: "governance.program.create", entityType: "Program", roles: [...STRUCTURE_ROLES], departmentId: data.departmentId },
      async (tx) => {
        const clash = await tx.program.findUnique({ where: { code: data.code }, select: { id: true } }).catch(() => null);
        if (clash) throw coded("CODE_EXISTS", 409, `Program code ${data.code} already exists.`);
        await tx.department.findUniqueOrThrow({ where: { id: data.departmentId } });
        const created = await tx.program.create({
          data: { code: data.code, name: data.name, departmentId: data.departmentId, degreeType: data.degreeType ?? null },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("governance-colleges", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function deactivateProgram(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "governance.program.deactivate", entityType: "Program", roles: [...STRUCTURE_ROLES] },
      async (tx) => {
        const updated = await tx.program.update({ where: { id }, data: { isActive: false }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function reactivateProgram(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "governance.program.reactivate", entityType: "Program", roles: [...STRUCTURE_ROLES] },
      async (tx) => {
        const updated = await tx.program.update({ where: { id }, data: { isActive: true }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

// ---------- Subjects (courses) ----------

export async function createSubjectSenior(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = subjectCreateSchema.parse(input);
    const row = await withAudit(
      { action: "subject.create", entityType: "Subject", roles: [...STRUCTURE_ROLES] },
      async (tx) => {
        const created = await tx.subject.create({ data });
        return { entityId: created.id, value: { id: created.id } };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function deactivateSubject(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "subject.deactivate", entityType: "Subject", roles: [...STRUCTURE_ROLES] },
      async (tx) => {
        const updated = await tx.subject.update({ where: { id }, data: { isActive: false }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function reactivateSubject(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "subject.reactivate", entityType: "Subject", roles: [...STRUCTURE_ROLES] },
      async (tx) => {
        const updated = await tx.subject.update({ where: { id }, data: { isActive: true }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}
