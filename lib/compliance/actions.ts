"use server";

import { z } from "zod";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { complianceAssessmentSchema, complianceControlSchema } from "@/lib/enterprise/schemas";
import { storeFile } from "@/lib/admissions/storage";
import { revalidateTag } from "next/cache";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err && typeof err === "object" && "code" in err && "status" in err) {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  return toActionError(err);
}

const COMPLIANCE_ROLES = ["ADMIN", "ICT_ADMIN"] as const;

export async function updateComplianceControl(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = complianceControlSchema.partial().parse(input);
    const row = await withAudit(
      { action: "compliance.control.update", entityType: "ComplianceControl", roles: [...COMPLIANCE_ROLES] },
      async (tx) => {
        const updated = await tx.complianceControl.update({
          where: { id },
          data: {
            ...(data.implementationStatus !== undefined ? { implementationStatus: data.implementationStatus } : {}),
            ...(data.evidenceBlobUrlsJson !== undefined ? { evidenceBlobUrlsJson: data.evidenceBlobUrlsJson as never } : {}),
            ...(data.ownerUserId !== undefined ? { ownerUserId: data.ownerUserId } : {}),
            ...(data.nextReviewAt !== undefined ? { nextReviewAt: data.nextReviewAt } : {}),
            ...(data.notes !== undefined ? { notes: data.notes } : {}),
            lastReviewedAt: new Date(),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    revalidateTag("compliance-readiness", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function createComplianceAssessment(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = complianceAssessmentSchema.parse(input);
    const row = await withAudit(
      { action: "compliance.assessment.create", entityType: "ComplianceAssessment", roles: [...COMPLIANCE_ROLES] },
      async (tx) => {
        const created = await tx.complianceAssessment.create({
          data: {
            frameworkCode: data.frameworkCode, assessorName: data.assessorName,
            overallScore: data.overallScore ?? null, findingsJson: data.findingsJson as never,
            reportBlobUrl: data.reportBlobUrl ?? null, nextAssessmentDueAt: data.nextAssessmentDueAt ?? null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("compliance-readiness", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function linkSystemEvidence(controlId: string, input: { artifactType: string; artifactRef: string; description?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ artifactType: z.string().min(1), artifactRef: z.string().min(1), description: z.string().optional() }).parse(input);
    const row = await withAudit(
      { action: "compliance.control.update", entityType: "SystemEvidenceLink", roles: [...COMPLIANCE_ROLES] },
      async (tx) => {
        const created = await tx.systemEvidenceLink.upsert({
          where: { controlId_artifactRef: { controlId, artifactRef: parsed.artifactRef } },
          update: { description: parsed.description ?? null },
          create: { controlId, artifactType: parsed.artifactType, artifactRef: parsed.artifactRef, description: parsed.description ?? null },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/**
 * Generate a PDF evidence pack for a control: linked artifacts, live counts
 * from the audit/read/role ledgers, and configured limits snapshot.
 * Readiness evidence only — this does NOT claim certification.
 */
export async function generateControlEvidence(controlId: string): Promise<ActionResult<{ pdfBlobUrl: string }>> {
  try {
    await requireRole(...COMPLIANCE_ROLES);
    const control = await prisma.complianceControl.findUniqueOrThrow({
      where: { id: controlId },
      include: { evidenceLinks: true },
    });
    const since = new Date(Date.now() - 90 * 86400000);
    const [auditCount, readCount, activeRoles, limits, footprintViews] = await Promise.all([
      prisma.auditLog.count({ where: { createdAt: { gte: since } } }).catch(() => 0),
      prisma.readAccessLog.count({ where: { accessedAt: { gte: since } } }).catch(() => 0),
      prisma.roleAssignment.count({ where: { status: "ACTIVE" } }).catch(() => 0),
      prisma.userAccessLimit.count({ where: { isActive: true } }).catch(() => 0),
      prisma.footprintViewLog.count({ where: { accessedAt: { gte: since } } }).catch(() => 0),
    ]);
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const page = doc.addPage([595, 842]);
    let y = 780;
    const line = (text: string, size = 12, f = font) => { page.drawText(text.slice(0, 115), { x: 50, y, size, font: f, color: rgb(0.1, 0.1, 0.1) }); y -= size + 8; };
    line(process.env.INSTITUTION_NAME ?? "University Registrar", 16, bold);
    y -= 16;
    line(`COMPLIANCE EVIDENCE PACK — ${control.frameworkCode} ${control.controlId}`, 14, bold);
    line(`Control: ${control.title}`);
    line(`Status: ${control.implementationStatus} · Category: ${control.category}`);
    line(`Generated: ${new Date().toISOString()} (readiness evidence — not a certification claim)`);
    y -= 8;
    line("Linked system artifacts:", 12, bold);
    for (const link of control.evidenceLinks) line(`- [${link.artifactType}] ${link.artifactRef}${link.description ? ` — ${link.description}` : ""}`);
    if (!control.evidenceLinks.length) line("- (none linked yet)");
    y -= 8;
    line("Live ledger snapshot (last 90 days):", 12, bold);
    line(`- AuditLog rows: ${auditCount}`);
    line(`- ReadAccessLog rows: ${readCount}`);
    line(`- FootprintViewLog rows: ${footprintViews}`);
    line(`- Active RoleAssignments: ${activeRoles}`);
    line(`- Active UserAccessLimits: ${limits}`);
    const bytes = await doc.save();
    const pdfBlobUrl = await storeFile(`compliance/evidence/${control.frameworkCode.replace(/[^A-Za-z0-9]/g, "")}-${control.controlId.replace(/[^A-Za-z0-9.]/g, "_")}.pdf`, bytes, "application/pdf");
    await prisma.complianceControl.update({
      where: { id: controlId },
      data: { evidenceBlobUrlsJson: [...(((control.evidenceBlobUrlsJson as string[] | null) ?? [])), pdfBlobUrl] as never, lastReviewedAt: new Date() },
    }).catch(() => undefined);
    const { writeAudit } = await import("@/lib/audit/log");
    await writeAudit({ actorId: (await requireRole(...COMPLIANCE_ROLES)).id, action: "compliance.evidence.generate", entityType: "ComplianceControl", entityId: controlId, after: { pdfBlobUrl } }).catch(() => undefined);
    revalidateTag("compliance-readiness", "max");
    return { ok: true, data: { pdfBlobUrl } };
  } catch (err) { return fail(err); }
}
