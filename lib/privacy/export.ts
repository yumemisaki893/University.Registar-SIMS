"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { ForbiddenError } from "@/lib/auth/errors";

/**
 * Data-subject export. Phase 1: Admin only. Phase 2 (spec §10) widens this:
 * Admin/Registrar may export any student; a Student may export only their own
 * linked record. This is an intentional, flagged change from the Phase 1 rule.
 */
export async function exportStudentData(studentId: string) {
  const actor = await requireUser();
  const id = z.string().min(1).parse(studentId);

  if (actor.role === "STUDENT") {
    const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
    if (!me?.linkedStudentId || me.linkedStudentId !== id) {
      throw new ForbiddenError("Students may only export their own data.");
    }
  } else if (actor.role !== "ADMIN" && actor.role !== "REGISTRAR") {
    throw new ForbiddenError("This action requires one of: ADMIN, REGISTRAR.");
  }

  const student = await prisma.student.findUnique({
    where: { id },
    include: {
      enrollments: { include: { section: { include: { subject: true } }, term: true } },
      generatedIds: { include: { template: true } },
      rectificationRequests: true,
      photos: true,
    },
  });
  if (!student) throw new Error(`Student not found: ${id}`);

  // JSON round-trip: Dates → ISO strings, fully serializable Server Action return.
  const bundle = JSON.parse(
    JSON.stringify({
      exportedAt: new Date().toISOString(),
      exportedBy: actor.id,
      student,
    }),
  ) as Record<string, unknown>;
  return bundle;
}
