"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { setActiveCampus } from "@/lib/campus/scope";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  return toActionError(err);
}

export async function switchCampus(campusId: string): Promise<ActionResult<{ campusId: string }>> {
  try {
    await requireRole("ADMIN", "REGISTRAR");
    const campus = await prisma.institutionCampus.findUniqueOrThrow({ where: { id: campusId } });
    await setActiveCampus(campus.id);
    const { writeAudit } = await import("@/lib/audit/log");
    const { requireUser } = await import("@/lib/auth/guards");
    const actor = await requireUser();
    await writeAudit({
      actorId: actor.id,
      action: "campus.switch",
      entityType: "InstitutionCampus",
      entityId: campus.id,
      after: { code: campus.code },
    }).catch(() => undefined);
    return { ok: true, data: { campusId: campus.id } };
  } catch (err) {
    return fail(err);
  }
}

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

export async function createCampus(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = campusSchema.parse(input);
    const result = await withAudit(
      { action: "campus.create", entityType: "InstitutionCampus", roles: ["ADMIN"] },
      async (tx) => {
        if (data.isMain) await tx.institutionCampus.updateMany({ where: { isMain: true }, data: { isMain: false } });
        const row = await tx.institutionCampus.create({ data });
        return { entityId: row.id, value: { id: row.id } };
      },
    );
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}
