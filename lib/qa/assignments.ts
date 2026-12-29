"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import type { CurrentUser } from "@/lib/auth/session";
import type { Role } from "@/generated/prisma/client";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  return toActionError(err);
}

const assignSchema = z.object({
  facultyId: z.string().min(1),
  program: z.string().trim().min(1),
  role: z.enum(["PROGRAM_CHAIR", "AREA_COORDINATOR", "OBE_COORDINATOR", "ACCREDITATION_LEAD"]).default("PROGRAM_CHAIR"),
});

export async function assignProgramRole(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = assignSchema.parse(input);
    const existing = await prisma.programAssignment.findFirst({
      where: { facultyId: data.facultyId, program: data.program, role: data.role, isActive: true, endAt: null },
    });
    if (existing) {
      return { ok: false, error: { code: "DUPLICATE_ASSIGNMENT", status: 409, message: "Faculty already holds this active assignment." } };
    }
    const row = await withAudit(
      { action: "qa.program.assign", entityType: "ProgramAssignment", roles: ["ADMIN", "QUALITY_ASSURANCE_OFFICER"] },
      async (tx, actor) => {
        const created = await tx.programAssignment.create({
          data: { facultyId: data.facultyId, program: data.program, role: data.role, assignedById: actor.id },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function endProgramAssignment(assignmentId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { reason: r } = z.object({ reason: z.string().trim().min(1, "A reason is required.") }).parse({ reason });
    void r;
    const row = await withAudit(
      { action: "qa.program.unassign", entityType: "ProgramAssignment", roles: ["ADMIN", "QUALITY_ASSURANCE_OFFICER"] },
      async (tx) => {
        const updated = await tx.programAssignment.update({
          where: { id: assignmentId },
          data: { isActive: false, endAt: new Date() },
          select: { id: true },
        });
        return { entityId: assignmentId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function getProgramsForChair(facultyId: string): Promise<string[]> {
  const rows = await prisma.programAssignment.findMany({
    where: { facultyId, isActive: true, endAt: null },
    select: { program: true },
  });
  return [...new Set(rows.map((r) => r.program))];
}

/** Faculty record for the signed-in user (via Faculty.userId), if any. */
export async function getCurrentFacultyRecord() {
  const user = await requireUser().catch(() => null);
  if (!user) return null;
  if (user.role !== "PROGRAM_CHAIR" && user.role !== "FACULTY") return null;
  return prisma.faculty.findFirst({ where: { userId: user.id } }).catch(() => null);
}

/**
 * Program-scope guard (spec deliverable 3): Admin/Registrar/QA Officer pass;
 * PROGRAM_CHAIR passes only with an active assignment for the program;
 * FACULTY passes only with any active program assignment; others denied.
 */
export async function requireProgramAccess(actor: CurrentUser, program: string | null | undefined): Promise<void> {
  if (actor.role === "ADMIN" || actor.role === "REGISTRAR" || actor.role === "QUALITY_ASSURANCE_OFFICER") return;
  if (!program) return; // institutional-scope actions
  if (actor.role === "PROGRAM_CHAIR" || actor.role === "FACULTY") {
    const faculty = await prisma.faculty.findFirst({ where: { userId: actor.id }, select: { id: true } });
    if (!faculty) throw new ForbiddenError("No faculty record linked to your account.");
    const assignment = await prisma.programAssignment.findFirst({
      where: { facultyId: faculty.id, program, isActive: true, endAt: null },
      select: { id: true },
    });
    if (!assignment) throw new ForbiddenError(`Your account is not assigned to ${program}.`);
    return;
  }
  throw new ForbiddenError("Forbidden.");
}

export async function assertProgramAccessForCurrentUser(program: string | null | undefined): Promise<void> {
  const actor = await requireUser();
  await requireProgramAccess(actor, program);
}

