"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { withAudit } from "@/lib/audit/wrap";
import { researchCenterCreateSchema, researchCenterUpdateSchema } from "@/lib/research/schemas";
import { RESEARCH_DIRECTOR_ROLES, coded, fail, type ActionResult } from "@/lib/research/shared";
import { assertCampusAccess, assertDepartmentAccess } from "@/lib/governance/scope";
import { revalidateTag } from "next/cache";

export async function createResearchCenter(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = researchCenterCreateSchema.parse(input);
    const actor = await requireUser();
    if (!(RESEARCH_DIRECTOR_ROLES as readonly string[]).includes(actor.role)) throw coded("FORBIDDEN", 403, "RESEARCH_DIRECTOR or ADMIN required.");
    if (data.departmentId) await assertDepartmentAccess(actor, data.departmentId);
    await assertCampusAccess(actor, data.campusId);
    const row = await withAudit(
      { action: "research.center.create", entityType: "ResearchCenter", roles: [...RESEARCH_DIRECTOR_ROLES], departmentId: data.departmentId ?? null, campusId: data.campusId },
      async (tx) => {
        const clash = await tx.researchCenter.findUnique({ where: { code: data.code }, select: { id: true } }).catch(() => null);
        if (clash) throw coded("CODE_EXISTS", 409, `ResearchCenter code ${data.code} already exists.`);
        const created = await tx.researchCenter.create({
          data: {
            code: data.code, name: data.name, type: data.type,
            departmentId: data.departmentId ?? null, campusId: data.campusId,
            directorId: data.directorId ?? null, focusAreasJson: data.focusAreasJson as never,
            description: data.description ?? null, establishedAt: data.establishedAt ?? null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("research-centers", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateResearchCenter(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = researchCenterUpdateSchema.parse(input);
    const actor = await requireUser();
    if (!(RESEARCH_DIRECTOR_ROLES as readonly string[]).includes(actor.role)) throw coded("FORBIDDEN", 403, "RESEARCH_DIRECTOR or ADMIN required.");
    const existing = await prisma.researchCenter.findUniqueOrThrow({ where: { id } });
    const row = await withAudit(
      { action: "research.center.update", entityType: "ResearchCenter", roles: [...RESEARCH_DIRECTOR_ROLES], departmentId: existing.departmentId, campusId: existing.campusId },
      async (tx) => {
        const updated = await tx.researchCenter.update({
          where: { id },
          data: {
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.description !== undefined ? { description: data.description } : {}),
            ...(data.focusAreasJson !== undefined ? { focusAreasJson: data.focusAreasJson as never } : {}),
            ...(data.directorId !== undefined ? { directorId: data.directorId } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function deactivateResearchCenter(id: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(5) }).parse({ reason });
    const row = await withAudit(
      { action: "research.center.deactivate", entityType: "ResearchCenter", roles: [...RESEARCH_DIRECTOR_ROLES], contextJson: { reason: parsed.reason } },
      async (tx) => {
        const [projects, grants] = await Promise.all([
          tx.researchProject.count({ where: { centerId: id, status: { in: ["PROPOSAL", "APPROVED", "ACTIVE", "ON_HOLD"] } } }),
          tx.researchGrant.count({ where: { leadCenterId: id, status: { in: ["PROPOSAL", "SUBMITTED", "APPROVED", "ACTIVE", "EXTENDED"] } } }).catch(() => 0),
        ]);
        if (projects > 0 || grants > 0) throw coded("CENTER_IN_USE", 409, `Center has ${projects} open projects and ${grants} open grants.`);
        const updated = await tx.researchCenter.update({ where: { id }, data: { isActive: false }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}
