"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { notify } from "@/lib/notifications/send";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  return toActionError(err);
}

const RESOURCES = ["grades", "attendance", "finances", "conduct", "campus_services"] as const;

export async function getParentConsent(studentGuardianId: string): Promise<ActionResult<Record<string, unknown>>> {
  try {
    const actor = await requireUser();
    const link = await prisma.studentGuardian.findUniqueOrThrow({ where: { id: studentGuardianId }, include: { guardian: { select: { userId: true } } } });
    if (actor.role === "STUDENT") {
      const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
      if (!me?.linkedStudentId || me.linkedStudentId !== link.studentId) throw new ForbiddenError("Students manage only their own guardian consent.");
    } else if (actor.role !== "ADMIN" && actor.role !== "REGISTRAR") {
      throw new ForbiddenError("Forbidden.");
    }
    return { ok: true, data: JSON.parse(JSON.stringify(link)) as Record<string, unknown> };
  } catch (err) {
    return fail(err);
  }
}

export async function setGuardianConsent(
  studentGuardianId: string,
  consentToShare: boolean,
  sharedResources?: string[],
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const link = await prisma.studentGuardian.findUniqueOrThrow({ where: { id: studentGuardianId }, include: { guardian: { select: { userId: true } } } });
    if (actor.role === "STUDENT") {
      const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
      if (!me?.linkedStudentId || me.linkedStudentId !== link.studentId) {
        throw new ForbiddenError("Students manage only their own guardian consent.");
      }
    } else if (actor.role !== "ADMIN") {
      throw new ForbiddenError("Only the student (or Admin) may change guardian consent.");
    }
    const resources = (sharedResources ?? []).filter((r) => (RESOURCES as readonly string[]).includes(r));
    await withAudit(
      {
        action: consentToShare ? "parent.consent.grant" : "parent.consent.revoke",
        entityType: "StudentGuardian",
        roles: actor.role === "STUDENT" ? ["STUDENT"] : ["ADMIN"],
        loadBefore: async () => link,
      },
      async (tx) => {
        await tx.studentGuardian.update({
          where: { id: studentGuardianId },
          data: {
            consentToShare,
            sharedResourcesJson: resources as never,
            consentGivenAt: consentToShare ? new Date() : link.consentGivenAt,
            consentRevokedAt: consentToShare ? null : new Date(),
          },
        });
        return { entityId: studentGuardianId, value: { id: studentGuardianId } };
      },
    );
    if (link.guardian.userId) {
      await notify({
        recipientId: link.guardian.userId,
        type: "parent.consent.changed",
        title: consentToShare ? "Sharing consent updated" : "Sharing consent revoked",
        body: consentToShare
          ? `Sharing enabled for: ${resources.join(", ") || "none"}.`
          : "The student revoked sharing consent. Access ends immediately.",
        linkUrl: "/parent",
      }).catch(() => undefined);
    }
    return { ok: true, data: { id: studentGuardianId } };
  } catch (err) {
    return fail(err);
  }
}

/** Parent access gate: returns the link if consent currently includes `resource`, else throws ForbiddenError. */
export async function assertParentConsent(studentId: string, resource: (typeof RESOURCES)[number]) {
  const actor = await requireUser();
  if (actor.role !== "PARENT") throw new ForbiddenError("Forbidden.");
  const link = await prisma.studentGuardian.findFirst({
    where: { studentId, guardian: { userId: actor.id }, consentToShare: true, consentRevokedAt: null },
  });
  const resources = (link?.sharedResourcesJson as string[] | null) ?? [];
  if (!link || !resources.includes(resource)) {
    throw new ForbiddenError(`Consent does not include ${resource} (or was revoked).`);
  }
  return link;
}

export async function logParentView(studentId: string, resource: (typeof RESOURCES)[number]) {
  const actor = await requireUser();
  const { writeAudit } = await import("@/lib/audit/log");
  await writeAudit({
    actorId: actor.id,
    action: `parent.view.${resource}` as never,
    entityType: "Student",
    entityId: studentId,
    after: { resource },
  }).catch(() => undefined);
}
