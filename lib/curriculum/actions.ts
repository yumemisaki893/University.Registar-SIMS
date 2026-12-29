"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  return toActionError(err);
}

const requirementSchema = z.object({
  subjectId: z.string().optional(),
  category: z.enum(["GENERAL_EDUCATION", "MAJOR", "ELECTIVE", "PE", "NSTP", "INTERNSHIP", "THESIS"]),
  isRequired: z.boolean().default(true),
  minUnits: z.coerce.number().int().min(0).optional(),
  minGrade: z.string().trim().optional(),
  minSubjects: z.coerce.number().int().min(0).optional(),
  notes: z.string().trim().optional(),
});

const curriculumSchema = z.object({
  program: z.string().trim().min(1),
  version: z.string().trim().min(1),
  effectiveFrom: z.coerce.date(),
  effectiveUntil: z.coerce.date().optional(),
  totalUnits: z.coerce.number().int().min(1),
  gwaMinimum: z.coerce.number().min(1).max(5).default(3.0),
  residencyUnits: z.coerce.number().int().min(0).default(30),
  requirements: z.array(requirementSchema).default([]),
});

export async function createCurriculum(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = curriculumSchema.parse(input);
    const result = await withAudit(
      { action: "curriculum.create", entityType: "Curriculum", roles: ["ADMIN", "REGISTRAR"] },
      async (tx) => {
        const row = await tx.curriculum.create({
          data: {
            program: data.program,
            version: data.version,
            effectiveFrom: data.effectiveFrom,
            effectiveUntil: data.effectiveUntil ?? null,
            totalUnits: data.totalUnits,
            gwaMinimum: data.gwaMinimum,
            residencyUnits: data.residencyUnits,
            requirements: { create: data.requirements },
          },
          select: { id: true },
        });
        return { entityId: row.id, value: { id: row.id } };
      },
    );
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function updateCurriculum(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = curriculumSchema.partial().extend({ requirements: z.array(requirementSchema).optional() }).parse(input);
    const before = await prisma.curriculum.findUnique({ where: { id }, include: { requirements: true } });
    if (!before) throw new Error("Curriculum not found.");
    await withAudit(
      { action: "curriculum.update", entityType: "Curriculum", roles: ["ADMIN", "REGISTRAR"], loadBefore: async () => before },
      async (tx) => {
        const { requirements, ...fields } = data;
        await tx.curriculum.update({ where: { id }, data: fields });
        if (requirements) {
          await tx.curriculumRequirement.deleteMany({ where: { curriculumId: id } });
          if (requirements.length) await tx.curriculumRequirement.createMany({ data: requirements.map((r) => ({ ...r, curriculumId: id })) });
        }
        return { entityId: id, value: { id } };
      },
    );
    return { ok: true, data: { id } };
  } catch (err) {
    return fail(err);
  }
}

export async function archiveCurriculum(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const before = await prisma.curriculum.findUniqueOrThrow({ where: { id } });
    await withAudit(
      { action: "curriculum.archive", entityType: "Curriculum", roles: ["ADMIN", "REGISTRAR"], loadBefore: async () => before },
      async (tx) => {
        await tx.curriculum.update({ where: { id }, data: { isActive: false, effectiveUntil: new Date() } });
        return { entityId: id, value: { id } };
      },
    );
    return { ok: true, data: { id } };
  } catch (err) {
    return fail(err);
  }
}

export async function cloneCurriculum(id: string, newVersion: string): Promise<ActionResult<{ id: string }>> {
  try {
    const version = z.string().trim().min(1).parse(newVersion);
    const source = await prisma.curriculum.findUniqueOrThrow({ where: { id }, include: { requirements: true } });
    const result = await withAudit(
      { action: "curriculum.create", entityType: "Curriculum", roles: ["ADMIN", "REGISTRAR"], loadBefore: async () => ({ clonedFrom: id, version }) },
      async (tx) => {
        const row = await tx.curriculum.create({
          data: {
            program: source.program,
            version,
            effectiveFrom: new Date(),
            totalUnits: source.totalUnits,
            gwaMinimum: source.gwaMinimum,
            residencyUnits: source.residencyUnits,
            requirements: {
              create: source.requirements.map((r) => ({
                subjectId: r.subjectId,
                category: r.category,
                isRequired: r.isRequired,
                minUnits: r.minUnits,
                minGrade: r.minGrade,
                minSubjects: r.minSubjects,
                notes: r.notes,
              })),
            },
          },
          select: { id: true },
        });
        return { entityId: row.id, value: { id: row.id } };
      },
    );
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function listCurricula(): Promise<ActionResult<Record<string, unknown>[]>> {
  try {
    await requireRole("ADMIN", "REGISTRAR");
    const rows = await prisma.curriculum.findMany({
      orderBy: [{ program: "asc" }, { effectiveFrom: "desc" }],
      include: { requirements: true, _count: { select: { graduationApps: true } } },
    });
    return { ok: true, data: JSON.parse(JSON.stringify(rows)) as Record<string, unknown>[] };
  } catch (err) {
    return fail(err);
  }
}
