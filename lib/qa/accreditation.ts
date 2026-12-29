"use server";

import { z } from "zod";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import {
  accreditationBodySchema, accreditationCycleSchema, accreditationCycleUpdateSchema,
  accreditationRequirementSchema, accreditationStandardSchema, evidenceUploadSchema, reasonSchemaSafe,
} from "@/lib/qa/schemas";
import { assertProgramAccessForCurrentUser } from "@/lib/qa/assignments";
import { notify } from "@/lib/notifications/send";
import { storeFile } from "@/lib/admissions/storage";
import { revalidateTag } from "next/cache";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  return toActionError(err);
}

const QA = ["ADMIN", "QUALITY_ASSURANCE_OFFICER"] as const;

// ── Bodies / standards / requirements ───────────────────────────────────────

export async function createAccreditationBody(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = accreditationBodySchema.parse(input);
    const row = await withAudit(
      { action: "qa.accreditation.body.create", entityType: "AccreditationBody", roles: [...QA] },
      async (tx) => {
        const created = await tx.accreditationBody.create({ data, select: { id: true } });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function createAccreditationStandard(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = accreditationStandardSchema.parse(input);
    const row = await withAudit(
      { action: "qa.accreditation.standard.create", entityType: "AccreditationStandard", roles: [...QA] },
      async (tx) => {
        const created = await tx.accreditationStandard.create({
          data: { bodyId: data.bodyId, code: data.code, name: data.name, description: data.description ?? null, parentId: data.parentId ?? null, orderIndex: data.orderIndex },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function createAccreditationRequirement(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = accreditationRequirementSchema.parse(input);
    const row = await withAudit(
      { action: "qa.accreditation.requirement.create", entityType: "AccreditationRequirement", roles: [...QA] },
      async (tx) => {
        const created = await tx.accreditationRequirement.create({
          data: { standardId: data.standardId, code: data.code, statement: data.statement, evidenceHints: data.evidenceHints ?? null, required: data.required },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

// ── Cycles ──────────────────────────────────────────────────────────────────

export async function createAccreditationCycle(input: unknown): Promise<ActionResult<{ id: string; cycleLabel: string; requirementsCreated: number }>> {
  try {
    const actor = await requireRole("ADMIN", "QUALITY_ASSURANCE_OFFICER");
    const data = accreditationCycleSchema.parse(input);
    if (data.program) await assertProgramAccessForCurrentUser(data.program);
    const lead = await prisma.user.findUniqueOrThrow({ where: { id: data.leadOfficerId }, select: { role: true } });
    if (lead.role !== "QUALITY_ASSURANCE_OFFICER" && lead.role !== "ADMIN") {
      return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: "Lead officer must be QUALITY_ASSURANCE_OFFICER or ADMIN." } };
    }
    const body = await prisma.accreditationBody.findUniqueOrThrow({ where: { id: data.bodyId } });
    const cycleLabel = data.cycleLabel ?? `${body.code}-${data.program ?? "INSTITUTIONAL"}-${data.academicYear}`;
    const result = await withAudit(
      { action: "qa.accreditation.cycle.create", entityType: "AccreditationCycle", roles: [...QA] },
      async (tx) => {
        const cycle = await tx.accreditationCycle.create({
          data: {
            bodyId: data.bodyId, program: data.program ?? null, academicYear: data.academicYear,
            cycleLabel, level: data.level,
            targetSubmissionAt: data.targetSubmissionAt ?? null,
            visitAt: data.visitAt ?? null, visitEndAt: data.visitEndAt ?? null,
            leadOfficerId: data.leadOfficerId, createdById: actor.id,
          },
          select: { id: true },
        });
        // Instantiate requirement rows for the body's active standards.
        const requirements = await tx.accreditationRequirement.findMany({
          where: { standard: { bodyId: data.bodyId, isActive: true } },
          select: { id: true },
        });
        if (requirements.length) {
          await tx.accreditationCycleRequirement.createMany({
            data: requirements.map((r) => ({ cycleId: cycle.id, requirementId: r.id })),
            skipDuplicates: true,
          });
        }
        // Ensure a SelfStudy shell exists.
        await tx.selfStudy.create({ data: { cycleId: cycle.id } }).catch(() => undefined);
        return { entityId: cycle.id, value: { id: cycle.id, cycleLabel, requirementsCreated: requirements.length } };
      },
    );
    return { ok: true, data: result };
  } catch (err) { return fail(err); }
}

export async function updateAccreditationCycle(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = accreditationCycleUpdateSchema.parse(input);
    const cycle = await prisma.accreditationCycle.findUniqueOrThrow({ where: { id } });
    if (cycle.program) await assertProgramAccessForCurrentUser(cycle.program);
    const row = await withAudit(
      { action: "qa.accreditation.cycle.update", entityType: "AccreditationCycle", roles: [...QA] },
      async (tx) => {
        const updated = await tx.accreditationCycle.update({
          where: { id },
          data: {
            ...(data.cycleLabel !== undefined ? { cycleLabel: data.cycleLabel } : {}),
            ...(data.targetSubmissionAt !== undefined ? { targetSubmissionAt: data.targetSubmissionAt } : {}),
            ...(data.visitAt !== undefined ? { visitAt: data.visitAt } : {}),
            ...(data.visitEndAt !== undefined ? { visitEndAt: data.visitEndAt } : {}),
            ...(data.leadOfficerId !== undefined ? { leadOfficerId: data.leadOfficerId } : {}),
            ...(data.program !== undefined ? { program: data.program ?? null } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    revalidateTag("accreditation-progress", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

async function assertRequirementAccess(cycleRequirementId: string) {
  const actor = await requireUser();
  const cr = await prisma.accreditationCycleRequirement.findUniqueOrThrow({
    where: { id: cycleRequirementId },
    include: { cycle: { select: { program: true, bodyId: true } } },
  });
  if (actor.role === "ADMIN" || actor.role === "QUALITY_ASSURANCE_OFFICER") return { actor, cr };
  await assertProgramAccessForCurrentUser(cr.cycle.program);
  return { actor, cr };
}

export async function assignRequirement(cycleRequirementId: string, assigneeId: string, dueAt?: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("ADMIN", "QUALITY_ASSURANCE_OFFICER");
    const cr = await prisma.accreditationCycleRequirement.findUniqueOrThrow({
      where: { id: cycleRequirementId },
      include: { cycle: { select: { program: true, cycleLabel: true } } },
    });
    if (cr.cycle.program) await assertProgramAccessForCurrentUser(cr.cycle.program);
    const row = await withAudit(
      { action: "qa.accreditation.requirement.assign", entityType: "AccreditationCycleRequirement", roles: [...QA] },
      async (tx) => {
        const updated = await tx.accreditationCycleRequirement.update({
          where: { id: cycleRequirementId },
          data: { assignedToId: assigneeId, assignedAt: new Date(), dueAt: dueAt ? new Date(dueAt) : null, status: "IN_PROGRESS" },
          select: { id: true },
        });
        return { entityId: cycleRequirementId, value: updated };
      },
    );
    void actor;
    await notify({
      recipientId: assigneeId, type: "qa.requirement.assigned",
      title: "Accreditation requirement assigned",
      body: `${cr.cycle.cycleLabel}: a requirement was assigned to you${dueAt ? ` (due ${dueAt.slice(0, 10)})` : ""}.`,
      email: true,
    }).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateRequirementStatus(cycleRequirementId: string, status: string, note?: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.enum(["NOT_STARTED", "IN_PROGRESS", "EVIDENCE_COMPLETE", "READY_FOR_REVIEW", "REVIEWED", "DEFICIENT", "NOT_APPLICABLE"]).parse(status);
    const { cr } = await assertRequirementAccess(cycleRequirementId);
    void cr;
    const row = await withAudit(
      { action: "qa.accreditation.requirement.status", entityType: "AccreditationCycleRequirement", roles: ["ADMIN", "QUALITY_ASSURANCE_OFFICER", "PROGRAM_CHAIR", "FACULTY"] },
      async (tx) => {
        const updated = await tx.accreditationCycleRequirement.update({
          where: { id: cycleRequirementId },
          data: { status: parsed, ...(note !== undefined ? { reviewerNote: note } : {}) },
          select: { id: true },
        });
        return { entityId: cycleRequirementId, value: updated };
      },
    );
    revalidateTag("accreditation-progress", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function saveSelfStudyNarrative(cycleRequirementId: string, narrative: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { narrative: text } = z.object({ narrative: z.string().max(20000) }).parse({ narrative });
    const { actor, cr } = await assertRequirementAccess(cycleRequirementId);
    const changed = cr.selfStudyText !== text;
    const actorChanged = cr.selfStudyUpdatedById !== actor.id;
    await prisma.accreditationCycleRequirement.update({
      where: { id: cycleRequirementId },
      data: { selfStudyText: text, selfStudyUpdatedAt: new Date(), selfStudyUpdatedById: actor.id },
    });
    // Audit only on real change by a (possibly new) actor — autosave spam guard.
    if (changed && actorChanged) {
      await writeAudit({
        actorId: actor.id, action: "qa.accreditation.selfstudy.save",
        entityType: "AccreditationCycleRequirement", entityId: cycleRequirementId,
        after: { chars: text.length },
      }).catch(() => undefined);
    }
    return { ok: true, data: { id: cycleRequirementId } };
  } catch (err) { return fail(err); }
}

// ── Evidence (immutable, versioned) ─────────────────────────────────────────

export async function uploadEvidence(
  cycleRequirementId: string,
  input: { title: string; description?: string; file: { name: string; type: string; size: number; bytes: number[] }; sourceType?: string; sourceReference?: string },
): Promise<ActionResult<{ id: string; version: number }>> {
  try {
    const { actor, cr } = await assertRequirementAccess(cycleRequirementId);
    const meta = evidenceUploadSchema.parse({
      title: input.title, description: input.description,
      mimeType: input.file.type, sizeBytes: input.file.size,
      sourceType: input.sourceType ?? "UPLOADED", sourceReference: input.sourceReference,
    });
    const blobUrl = await storeFile(
      `accreditation/${cr.cycleId}/${cycleRequirementId}/${Date.now()}-${input.file.name.replace(/[^\w.\- ]/g, "_")}`,
      new Uint8Array(input.file.bytes), meta.mimeType,
    );
    const result = await prisma.$transaction(async (tx) => {
      const latest = await tx.accreditationEvidence.findFirst({
        where: { cycleRequirementId, isArchived: false },
        orderBy: { version: "desc" },
        select: { id: true, version: true },
      });
      const row = await tx.accreditationEvidence.create({
        data: {
          cycleRequirementId, title: meta.title, description: meta.description ?? null,
          blobUrl, blobKey: blobUrl, mimeType: meta.mimeType, sizeBytes: meta.sizeBytes,
          uploadedById: actor.id, sourceType: meta.sourceType, sourceReference: meta.sourceReference ?? null,
          version: (latest?.version ?? 0) + 1, supersedesId: latest?.id ?? null,
        },
        select: { id: true, version: true },
      });
      await tx.accreditationCycleRequirement.updateMany({
        where: { id: cycleRequirementId, status: "NOT_STARTED" },
        data: { status: "IN_PROGRESS" },
      });
      await writeAudit({
        actorId: actor.id, action: "qa.accreditation.evidence.upload",
        entityType: "AccreditationEvidence", entityId: row.id, tx,
        after: { cycleRequirementId, version: row.version, title: meta.title },
      });
      return row;
    });
    return { ok: true, data: result };
  } catch (err) { return fail(err); }
}

export async function archiveEvidence(evidenceId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { reason: r } = reasonSchemaSafe.parse({ reason });
    const row = await withAudit(
      { action: "qa.accreditation.evidence.archive", entityType: "AccreditationEvidence", roles: [...QA] },
      async (tx) => {
        const updated = await tx.accreditationEvidence.update({
          where: { id: evidenceId },
          data: { isArchived: true, description: r },
          select: { id: true },
        });
        return { entityId: evidenceId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/**
 * LINKED_SYSTEM_REPORT evidence: stores only a resolvable reference
 * (`report:<action>:<paramsJson>`), never a snapshot. The UI regenerates the
 * report live on click — deliberate design (spec deliverable 14): bodies see
 * current data; for a frozen submission copy use the self-study PDF.
 */
export async function linkSystemReport(
  cycleRequirementId: string,
  input: { title: string; reportAction: string; reportParams?: Record<string, unknown> },
): Promise<ActionResult<{ id: string }>> {
  try {
    const { actor } = await assertRequirementAccess(cycleRequirementId);
    const parsed = z.object({
      title: z.string().trim().min(1),
      reportAction: z.string().trim().min(1),
      reportParams: z.record(z.string(), z.unknown()).optional(),
    }).parse(input);
    const sourceReference = `report:${parsed.reportAction}:${JSON.stringify(parsed.reportParams ?? {})}`;
    const row = await prisma.$transaction(async (tx) => {
      const latest = await tx.accreditationEvidence.findFirst({
        where: { cycleRequirementId, isArchived: false },
        orderBy: { version: "desc" },
        select: { id: true, version: true },
      });
      const created = await tx.accreditationEvidence.create({
        data: {
          cycleRequirementId, title: parsed.title,
          blobUrl: "", blobKey: "", mimeType: "application/json", sizeBytes: 0,
          uploadedById: actor.id, sourceType: "SYSTEM_GENERATED", sourceReference,
          version: (latest?.version ?? 0) + 1, supersedesId: latest?.id ?? null,
        },
        select: { id: true },
      });
      await writeAudit({
        actorId: actor.id, action: "qa.accreditation.evidence.upload",
        entityType: "AccreditationEvidence", entityId: created.id, tx,
        after: { cycleRequirementId, sourceType: "SYSTEM_GENERATED", reportAction: parsed.reportAction },
      });
      return created;
    });
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

// ── Self-study PDF + submission ─────────────────────────────────────────────

export async function generateSelfStudyPdf(cycleId: string): Promise<ActionResult<{ pdfBlobUrl: string }>> {
  try {
    const actor = await requireRole("ADMIN", "QUALITY_ASSURANCE_OFFICER");
    const cycle = await prisma.accreditationCycle.findUniqueOrThrow({
      where: { id: cycleId },
      include: {
        body: true,
        requirements: {
          include: { requirement: { include: { standard: true } }, evidence: { where: { isArchived: false }, orderBy: { version: "desc" } } },
          orderBy: { requirement: { standard: { orderIndex: "asc" } } },
        },
      },
    });
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    let page = doc.addPage([595, 842]);
    let y = 780;
    const line = (text: string, size = 11, f = font) => {
      for (const chunk of wrap(text, 92)) {
        if (y < 60) { page = doc.addPage([595, 842]); y = 780; }
        page.drawText(chunk, { x: 50, y, size, font: f, color: rgb(0.1, 0.1, 0.1) });
        y -= size + 6;
      }
    };
    line(cycle.body.name.toUpperCase(), 15, bold);
    line(`SELF-STUDY — ${cycle.cycleLabel}`, 14, bold);
    line(`${cycle.program ?? "Institutional"} · ${cycle.academicYear} · Status: ${cycle.status}`, 11);
    y -= 10;
    line("Table of Contents", 13, bold);
    const ordered = [...cycle.requirements].sort((a, b) =>
      a.requirement.standard.orderIndex - b.requirement.standard.orderIndex || a.requirement.code.localeCompare(b.requirement.code));
    for (const r of ordered) line(`  ${r.requirement.standard.code} / ${r.requirement.code} — ${r.status}`, 10);
    y -= 8;
    let lastStandard = "";
    for (const r of ordered) {
      if (r.requirement.standard.code !== lastStandard) {
        lastStandard = r.requirement.standard.code;
        y -= 6;
        line(`${r.requirement.standard.code} — ${r.requirement.standard.name}`, 13, bold);
      }
      line(`${r.requirement.code}: ${r.requirement.statement}`, 11, bold);
      if (r.selfStudyText) line(r.selfStudyText, 11);
      else line("(narrative pending)", 11);
      const latest = r.evidence[0];
      if (latest) line(`Evidence: ${latest.title} (v${latest.version}, ${latest.sourceType})`, 10);
      y -= 8;
    }
    y -= 10;
    line("Appendix — Evidence Index", 13, bold);
    let n = 1;
    for (const r of ordered) {
      for (const ev of r.evidence) {
        line(`[${n++}] ${r.requirement.code} — ${ev.title} (${ev.sourceType}, v${ev.version})`, 10);
      }
    }
    const bytes = await doc.save();
    const pdfBlobUrl = await storeFile(`accreditation/${cycleId}/self-study.pdf`, bytes, "application/pdf");
    const selfStudy = await prisma.selfStudy.upsert({
      where: { cycleId },
      update: { pdfBlobUrl, pdfGeneratedAt: new Date() },
      create: { cycleId, pdfBlobUrl, pdfGeneratedAt: new Date() },
    });
    await writeAudit({
      actorId: actor.id, action: "qa.accreditation.selfstudy.generate",
      entityType: "SelfStudy", entityId: selfStudy.id,
      after: { cycleId, pdfBlobUrl },
    }).catch(() => undefined);
    revalidateTag("accreditation-progress", "max");
    return { ok: true, data: { pdfBlobUrl } };
  } catch (err) { return fail(err); }
}

export async function submitSelfStudy(cycleId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("ADMIN", "QUALITY_ASSURANCE_OFFICER");
    const cycle = await prisma.accreditationCycle.findUniqueOrThrow({
      where: { id: cycleId },
      include: { requirements: { include: { requirement: true, evidence: { where: { isArchived: false } } } }, selfStudy: true },
    });
    const incomplete = cycle.requirements
      .filter((r) => r.requirement.required && !(r.status === "READY_FOR_REVIEW" || r.status === "REVIEWED"))
      .map((r) => r.requirement.code);
    const noEvidence = cycle.requirements
      .filter((r) => r.requirement.required && r.evidence.length === 0)
      .map((r) => r.requirement.code);
    const blockers = [...new Set([...incomplete, ...noEvidence])];
    if (blockers.length) {
      return { ok: false, error: { code: "REQUIREMENTS_INCOMPLETE", status: 422, message: `Incomplete requirements: ${blockers.join(", ")}` } };
    }
    if (!cycle.selfStudy?.pdfBlobUrl) {
      return { ok: false, error: { code: "PDF_NOT_GENERATED", status: 422, message: "Generate the self-study PDF before submitting." } };
    }
    const row = await withAudit(
      { action: "qa.accreditation.selfstudy.submit", entityType: "SelfStudy", roles: [...QA] },
      async (tx) => {
        const updated = await tx.selfStudy.update({
          where: { cycleId },
          data: { status: "SUBMITTED", submittedAt: new Date(), submittedById: actor.id },
          select: { id: true },
        });
        await tx.accreditationCycle.update({ where: { id: cycleId }, data: { status: "SELF_STUDY_SUBMITTED" } });
        return { entityId: updated.id, value: updated };
      },
    );
    await notify({
      recipientId: cycle.leadOfficerId, type: "qa.selfstudy.submitted",
      title: "Self-study submitted",
      body: `${cycle.cycleLabel} self-study has been submitted.`,
      email: true,
    }).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordVisitOutcome(
  cycleId: string,
  input: { status: string; reportBlobUrl?: string; notes?: string; conditions?: string },
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("ADMIN");
    const parsed = z.object({
      status: z.enum(["ACCREDITED", "WITH_CONDITIONS", "PROBATION", "DENIED"]),
      reportBlobUrl: z.string().min(1, "Official outcome report is required."),
      notes: z.string().optional(),
      conditions: z.string().optional(),
    }).parse(input);
    const cycle = await prisma.accreditationCycle.findUniqueOrThrow({ where: { id: cycleId } });
    const row = await withAudit(
      { action: "qa.accreditation.cycle.outcome", entityType: "AccreditationCycle", roles: ["ADMIN"] },
      async (tx) => {
        const updated = await tx.accreditationCycle.update({
          where: { id: cycleId },
          data: { status: parsed.status },
          select: { id: true },
        });
        await writeAudit({
          actorId: actor.id, action: "qa.accreditation.cycle.outcome",
          entityType: "AccreditationEvidence", entityId: null, tx,
          after: { cycleId, reportBlobUrl: parsed.reportBlobUrl, conditions: parsed.conditions ?? null, notes: parsed.notes ?? null },
        }).catch(() => undefined);
        return { entityId: cycleId, value: updated };
      },
    );
    await notify({
      recipientId: cycle.leadOfficerId, type: "qa.cycle.outcome.recorded",
      title: "Accreditation outcome recorded",
      body: `${cycle.cycleLabel}: ${parsed.status.replace(/_/g, " ")}.`,
      email: true,
    }).catch(() => undefined);
    revalidateTag("accreditation-progress", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    let cur = "";
    for (const w of words) {
      if ((cur + " " + w).trim().length > width) { out.push(cur.trim()); cur = w; }
      else cur += " " + w;
    }
    out.push(cur.trim());
  }
  return out.filter(Boolean);
}
