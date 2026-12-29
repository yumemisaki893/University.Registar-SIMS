import "server-only";
import type { Prisma } from "@/generated/prisma/client";

/**
 * Transactional draft clone for curriculum revisions (Phase 11, deliverable 6).
 * Unlike the Phase 7 `cloneCurriculum` action (Admin/Registrar, activates
 * immediately), this helper runs inside the caller's transaction and creates
 * the proposed curriculum INACTIVE (draft) until applyApprovedRevisions()
 * activates it on its effective date. Flagged contract strain: see
 * PHASE11_QA_IR.md — Phase 7 action unchanged.
 */
export async function cloneCurriculumDraftTx(
  tx: Prisma.TransactionClient,
  sourceCurriculumId: string,
  newVersion: string,
): Promise<{ id: string; version: string }> {
  const source = await tx.curriculum.findUniqueOrThrow({
    where: { id: sourceCurriculumId },
    include: { requirements: true },
  });
  const row = await tx.curriculum.create({
    data: {
      program: source.program,
      version: newVersion,
      effectiveFrom: new Date(),
      totalUnits: source.totalUnits,
      gwaMinimum: source.gwaMinimum,
      residencyUnits: source.residencyUnits,
      isActive: false,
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
    select: { id: true, version: true },
  });
  return row;
}
