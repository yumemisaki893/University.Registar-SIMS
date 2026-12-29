"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { collegeCreateSchema, programCreateSchema, subDepartmentCreateSchema } from "@/lib/governance/schemas";
import { CAPABILITIES, can } from "@/lib/governance/permissions";
import { InsufficientRoleError } from "@/lib/governance/errors";
import { assertDepartmentAccess } from "@/lib/governance/scope";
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

const DEPT_MANAGE_ROLES = ["ICT_ADMIN", "ADMIN"] as const;

export async function createCollege(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = collegeCreateSchema.parse(input);
    const actor = await requireUser();
    if (!can(actor.role, CAPABILITIES.departmentCreate)) throw new InsufficientRoleError("Your role cannot create Colleges.");
    const row = await withAudit(
      { action: "governance.college.create", entityType: "Department", roles: [...DEPT_MANAGE_ROLES], campusId: data.campusId, contextJson: { reason: data.reason, code: data.code } },
      async (tx) => {
        const clash = await tx.department.findUnique({ where: { code: data.code }, select: { id: true } }).catch(() => null);
        if (clash) throw coded("CODE_EXISTS", 409, `Department code ${data.code} already exists.`);
        const created = await tx.department.create({
          data: {
            code: data.code, name: data.name, shortName: data.shortName ?? null,
            type: "COLLEGE", parentId: null, campusId: data.campusId,
            contactEmail: data.contactEmail ?? null, contactPhone: data.contactPhone ?? null,
            officeLocation: data.officeLocation ?? null,
            headId: data.headId ?? null,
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
    const actor = await requireUser();
    if (!can(actor.role, CAPABILITIES.departmentCreate)) throw new InsufficientRoleError("Your role cannot create departments.");
    const row = await withAudit(
      { action: "governance.department.create", entityType: "Department", roles: [...DEPT_MANAGE_ROLES], campusId: data.campusId, contextJson: { reason: data.reason, code: data.code, parentCollegeId: data.parentCollegeId } },
      async (tx) => {
        const clash = await tx.department.findUnique({ where: { code: data.code }, select: { id: true } }).catch(() => null);
        if (clash) throw coded("CODE_EXISTS", 409, `Department code ${data.code} already exists.`);
        await tx.department.findUniqueOrThrow({ where: { id: data.parentCollegeId } });
        const created = await tx.department.create({
          data: {
            code: data.code, name: data.name, shortName: data.shortName ?? null,
            type: "DEPARTMENT", parentId: data.parentCollegeId, campusId: data.campusId,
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

export async function updateCollege(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = collegeCreateSchema.partial().parse(input);
    const actor = await requireUser();
    if (!can(actor.role, CAPABILITIES.departmentCreate)) throw new InsufficientRoleError("Your role cannot update Colleges.");
    const existing = await prisma.department.findUniqueOrThrow({ where: { id } });
    const row = await withAudit(
      { action: "governance.college.update", entityType: "Department", roles: [...DEPT_MANAGE_ROLES], departmentId: id, campusId: existing.campusId, loadBefore: async () => existing },
      async (tx) => {
        const updated = await tx.department.update({
          where: { id },
          data: {
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.shortName !== undefined ? { shortName: data.shortName } : {}),
            ...(data.contactEmail !== undefined ? { contactEmail: data.contactEmail } : {}),
            ...(data.contactPhone !== undefined ? { contactPhone: data.contactPhone } : {}),
            ...(data.officeLocation !== undefined ? { officeLocation: data.officeLocation } : {}),
            ...(data.campusId !== undefined ? { campusId: data.campusId } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    revalidateTag("governance-colleges", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function deactivateCollege(id: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(5) }).parse({ reason });
    const row = await withAudit(
      { action: "governance.college.deactivate", entityType: "Department", roles: [...DEPT_MANAGE_ROLES], departmentId: id, contextJson: { reason: parsed.reason } },
      async (tx) => {
        const [students, sections, faculty] = await Promise.all([
          tx.student.count({ where: { departmentId: id, softDeleted: false, status: "ACTIVE" } }),
          tx.section.count({ where: { departmentId: id, isActive: true } }),
          tx.faculty.count({ where: { departmentId: id, isActive: true } }),
        ]);
        if (students > 0 || sections > 0 || faculty > 0) {
          throw coded("COLLEGE_IN_USE", 409, `College has ${students} active students, ${sections} active sections, ${faculty} active faculty — cannot deactivate.`);
        }
        const updated = await tx.department.update({ where: { id }, data: { isActive: false }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    revalidateTag("governance-colleges", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/** Academic appointment — ADMIN only. ICT_ADMIN is never granted this (SoD). */
export async function assignCollegeHead(collegeId: string, facultyId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    if (!can(actor.role, CAPABILITIES.collegeHeadAssign)) throw new InsufficientRoleError("Only ADMIN may assign a College head (academic appointment).");
    const row = await withAudit(
      { action: "governance.college.head.assign", entityType: "Department", roles: ["ADMIN"], departmentId: collegeId },
      async (tx) => {
        await tx.faculty.findUniqueOrThrow({ where: { id: facultyId } });
        const updated = await tx.department.update({
          where: { id: collegeId },
          data: { headId: facultyId },
          select: { id: true },
        });
        await tx.faculty.update({ where: { id: facultyId }, data: { isDepartmentHead: true } }).catch(() => undefined);
        return { entityId: collegeId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function createProgram(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = programCreateSchema.parse(input);
    const actor = await requireUser();
    if (!can(actor.role, CAPABILITIES.programCreate)) throw new InsufficientRoleError("Your role cannot create programs.");
    if (actor.role === "DEPARTMENT_ADMIN") await assertDepartmentAccess(actor, data.departmentId);
    const row = await withAudit(
      { action: "governance.program.create", entityType: "Program", roles: ["ICT_ADMIN", "ADMIN", "DEPARTMENT_ADMIN"], departmentId: data.departmentId },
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

export async function attachProgramToCampus(programId: string, campusId: string, input?: { openingYear?: number }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ openingYear: z.coerce.number().int().optional() }).parse(input ?? {});
    const actor = await requireUser();
    if (!can(actor.role, CAPABILITIES.programCampusMap)) throw new InsufficientRoleError("Your role cannot map programs to campuses.");
    const program = await prisma.program.findUniqueOrThrow({ where: { id: programId } });
    if (actor.role === "DEPARTMENT_ADMIN") await assertDepartmentAccess(actor, program.departmentId);
    const row = await withAudit(
      { action: "governance.program.campus.attach", entityType: "ProgramCampusOffering", roles: ["ICT_ADMIN", "ADMIN", "DEPARTMENT_ADMIN"], departmentId: program.departmentId, campusId },
      async (tx) => {
        const created = await tx.programCampusOffering.upsert({
          where: { programId_campusId: { programId, campusId } },
          update: { isActive: true, openingYear: parsed.openingYear ?? undefined },
          create: { programId, campusId, openingYear: parsed.openingYear ?? null },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function detachProgramFromCampus(offeringId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(5) }).parse({ reason });
    const actor = await requireUser();
    if (!can(actor.role, CAPABILITIES.programCampusMap)) throw new InsufficientRoleError("Your role cannot detach program campuses.");
    const offering = await prisma.programCampusOffering.findUniqueOrThrow({
      where: { id: offeringId },
      include: { program: { select: { departmentId: true, name: true } } },
    });
    if (actor.role === "DEPARTMENT_ADMIN") await assertDepartmentAccess(actor, offering.program.departmentId);
    const row = await withAudit(
      { action: "governance.program.campus.detach", entityType: "ProgramCampusOffering", roles: ["ICT_ADMIN", "ADMIN", "DEPARTMENT_ADMIN"], departmentId: offering.program.departmentId, campusId: offering.campusId, contextJson: { reason: parsed.reason } },
      async (tx) => {
        const [students, sections] = await Promise.all([
          tx.student.count({ where: { campusId: offering.campusId, program: offering.program.name, softDeleted: false, status: "ACTIVE" } }),
          tx.section.count({ where: { campusId: offering.campusId, isActive: true, subject: { program: offering.program.name } } }).catch(() => 0),
        ]);
        if (students > 0 || sections > 0) {
          throw coded("CAMPUS_HAS_ACTIVE_ENROLLMENTS", 409, `Campus has ${students} active students and ${sections} active sections in this program.`);
        }
        const updated = await tx.programCampusOffering.update({ where: { id: offeringId }, data: { isActive: false }, select: { id: true } });
        return { entityId: offeringId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function listColleges(): Promise<Array<Record<string, unknown>>> {
  await requireUser();
  const rows = await prisma.department.findMany({
    orderBy: [{ campusId: "asc" }, { name: "asc" }],
    include: { campus: { select: { code: true, name: true } }, head: { select: { firstName: true, lastName: true } }, _count: { select: { programs: true, students: true, faculty: true } } },
  });
  return JSON.parse(JSON.stringify(rows)) as Array<Record<string, unknown>>;
}

export async function getCollege(id: string): Promise<Record<string, unknown> | null> {
  await requireUser();
  const row = await prisma.department.findUnique({
    where: { id },
    include: {
      campus: { select: { code: true, name: true } },
      head: { select: { firstName: true, lastName: true } },
      parent: { select: { id: true, code: true, name: true } },
      children: { select: { id: true, code: true, name: true } },
      programs: { include: { campusOfferings: { include: { campus: { select: { code: true } } } } } },
      _count: { select: { students: true, faculty: true, sections: true, subjects: true } },
    },
  }).catch(() => null);
  return row ? (JSON.parse(JSON.stringify(row)) as Record<string, unknown>) : null;
}

export async function listProgramCampuses(programId: string): Promise<Array<Record<string, unknown>>> {
  await requireUser();
  const rows = await prisma.programCampusOffering.findMany({
    where: { programId },
    include: { campus: { select: { code: true, name: true } } },
    orderBy: { campus: { code: "asc" } },
  }).catch(() => []);
  return JSON.parse(JSON.stringify(rows)) as Array<Record<string, unknown>>;
}

