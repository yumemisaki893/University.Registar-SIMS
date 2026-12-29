"use server";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { ForbiddenError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { impactAssessmentSchema } from "@/lib/research/schemas";
import { EXTENSION_DIRECTOR_ROLES, fail, type ActionResult } from "@/lib/research/shared";
import { revalidateTag } from "next/cache";

export async function submitImpactAssessment(programId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = impactAssessmentSchema.parse(input);
    const actor = await requireUser();
    const program = await prisma.extensionProgram.findUniqueOrThrow({ where: { id: programId } });
    const fid = await prisma.faculty.findFirst({ where: { userId: actor.id }, select: { id: true } }).catch(() => null);
    const isLead = fid?.id === program.leadFacultyId;
    if (!isLead && !(EXTENSION_DIRECTOR_ROLES as readonly string[]).includes(actor.role)) throw new ForbiddenError("Only the lead faculty or EXTENSION_DIRECTOR may submit impact assessments.");
    const row = await withAudit(
      { action: "extension.impact.assess", entityType: "ExtensionImpactAssessment", roles: ["EXTENSION_DIRECTOR", "ADMIN", "FACULTY"], departmentId: program.departmentId, campusId: program.campusId },
      async (tx) => {
        const created = await tx.extensionImpactAssessment.create({
          data: {
            programId, assessmentType: data.assessmentType, assessmentDate: data.assessmentDate,
            assessorName: data.assessorName, methodology: data.methodology,
            sampleSize: data.sampleSize ?? null, findingsJson: data.findingsJson as never,
            recommendationsJson: (data.recommendationsJson ?? null) as never,
            reportBlobUrl: data.reportBlobUrl ?? null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("extension-impact", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

type AssessmentJson = Record<string, number | string | null> | null;

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/**
 * Pure aggregate over beneficiary baseline/final assessments.
 * Indicators present in both waves are compared as mean change + % change.
 */
export async function compareBaselineEndline(programId: string): Promise<{ beneficiaries: number; indicators: Array<{ key: string; baselineMean: number | null; endlineMean: number | null; change: number | null; pctChange: number | null; n: number }>; attendance: { activities: number; totalAttendance: number; avgSatisfaction: number | null } }> {
  const [beneficiaries, assessments, activities] = await Promise.all([
    prisma.extensionBeneficiary.findMany({
      where: { programId },
      select: { initialAssessmentJson: true, finalAssessmentJson: true },
      take: 10000,
    }).catch(() => []),
    prisma.extensionImpactAssessment.findMany({ where: { programId }, select: { assessmentType: true } }).catch(() => []),
    prisma.extensionActivity.findMany({ where: { programId }, select: { id: true, participants: true, attendances: { select: { attended: true, satisfactionScore: true } } } }).catch(() => []),
  ]);
  void assessments;
  const keys = new Set<string>();
  for (const b of beneficiaries) {
    for (const src of [b.initialAssessmentJson, b.finalAssessmentJson]) {
      if (src && typeof src === "object") for (const k of Object.keys(src as object)) keys.add(k);
    }
  }
  const indicators = [...keys].map((key) => {
    const base: number[] = [];
    const end: number[] = [];
    for (const b of beneficiaries) {
      const bv = num((b.initialAssessmentJson as AssessmentJson)?.[key]);
      const ev = num((b.finalAssessmentJson as AssessmentJson)?.[key]);
      if (bv !== null) base.push(bv);
      if (ev !== null) end.push(ev);
    }
    const mean = (xs: number[]) => (xs.length ? xs.reduce((a, c) => a + c, 0) / xs.length : null);
    const baselineMean = mean(base);
    const endlineMean = mean(end);
    const change = baselineMean !== null && endlineMean !== null ? Math.round((endlineMean - baselineMean) * 100) / 100 : null;
    const pctChange = change !== null && baselineMean ? Math.round((change / baselineMean) * 10000) / 100 : null;
    return { key, baselineMean, endlineMean, change, pctChange, n: Math.min(base.length, end.length) };
  }).filter((i) => i.baselineMean !== null || i.endlineMean !== null);
  const allAttendance = activities.flatMap((a) => a.attendances);
  const attended = allAttendance.filter((a) => a.attended);
  const sat = attended.map((a) => a.satisfactionScore).filter((v): v is number => typeof v === "number");
  return {
    beneficiaries: beneficiaries.length,
    indicators,
    attendance: {
      activities: activities.length,
      totalAttendance: attended.length,
      avgSatisfaction: sat.length ? Math.round((sat.reduce((a, c) => a + c, 0) / sat.length) * 100) / 100 : null,
    },
  };
}
