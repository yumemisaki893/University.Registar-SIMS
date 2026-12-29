"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import {
  defenseOutcomeSchema, defenseScheduleSchema, graduateProgramCreateSchema,
  graduateStudentEnrollSchema, publicationSchema, thesisProposalCreateSchema,
} from "@/lib/phase13/schemas";
import { revalidateTag } from "next/cache";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  if (err && typeof err === "object" && "code" in err && "status" in err) {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  return toActionError(err);
}

function coded(code: string, status: number, message: string): Error {
  const e = new Error(message);
  Object.assign(e, { code, status });
  return e;
}

const DIR = ["ADMIN", "GRADUATE_STUDIES_DIRECTOR"] as const;

export async function createGraduateProgram(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = graduateProgramCreateSchema.parse(input);
    const row = await withAudit(
      { action: "grad.program.create", entityType: "GraduateProgram", roles: [...DIR] },
      async (tx) => {
        const created = await tx.graduateProgram.create({ data, select: { id: true } });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function enrollGraduateStudent(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = graduateStudentEnrollSchema.parse(input);
    const student = await prisma.student.findUniqueOrThrow({ where: { id: data.studentId }, select: { status: true } });
    if (student.status !== "ACTIVE") {
      return { ok: false, error: { code: "STUDENT_NOT_ACTIVE", status: 422, message: "Graduate enrollment requires an ACTIVE student." } };
    }
    const existing = await prisma.graduateStudent.findUnique({ where: { studentId: data.studentId } });
    if (existing) {
      return { ok: false, error: { code: "ALREADY_GRADUATE_STUDENT", status: 409, message: "Student is already enrolled in a graduate program." } };
    }
    const row = await withAudit(
      { action: "grad.enroll", entityType: "GraduateStudent", roles: [...DIR] },
      async (tx) => {
        const created = await tx.graduateStudent.create({
          data: {
            studentId: data.studentId, graduateProgramId: data.graduateProgramId,
            track: data.track ?? null, major: data.major ?? null,
            expectedGraduationAt: data.expectedGraduationAt ?? null,
          },
          select: { id: true },
        });
        await tx.student.update({ where: { id: data.studentId }, data: { isGraduateStudent: true } });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function assignThesisAdviser(graduateStudentId: string, facultyId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ facultyId: z.string().min(1) }).parse({ facultyId });
    const faculty = await prisma.faculty.findUniqueOrThrow({ where: { id: parsed.facultyId } });
    if (!faculty.isThesisAdvisor) {
      return { ok: false, error: { code: "NOT_THESIS_ADVISOR", status: 422, message: "Faculty is not flagged as a thesis advisor." } };
    }
    const load = await prisma.graduateStudent.count({ where: { adviserId: parsed.facultyId } });
    if (load >= faculty.maxThesisLoad) {
      return { ok: false, error: { code: "ADVISER_AT_CAPACITY", status: 409, message: `Adviser load ${load} reached maxThesisLoad ${faculty.maxThesisLoad}.` } };
    }
    const row = await withAudit(
      { action: "grad.adviser.assign", entityType: "GraduateStudent", roles: [...DIR] },
      async (tx) => {
        const updated = await tx.graduateStudent.update({
          where: { id: graduateStudentId },
          data: { adviserId: parsed.facultyId, adviserAssignedAt: new Date() },
          select: { id: true },
        });
        return { entityId: graduateStudentId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function scheduleComprehensiveExam(graduateStudentId: string, input: { scheduledAt: string; panelistsJson?: unknown }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ scheduledAt: z.coerce.date(), panelistsJson: z.unknown().optional() }).parse(input);
    const row = await withAudit(
      { action: "grad.comp.exam.schedule", entityType: "DefenseSchedule", roles: [...DIR] },
      async (tx, actor) => {
        const gs = await tx.graduateStudent.findUniqueOrThrow({ where: { id: graduateStudentId }, select: { thesisStage: true } });
        const created = await tx.defenseSchedule.create({
          data: {
            graduateStudentId, defenseType: "COMPREHENSIVE_EXAM",
            scheduledAt: parsed.scheduledAt, durationMinutes: 180,
            panelistsJson: (parsed.panelistsJson ?? []) as never,
            titleAtTime: "Comprehensive Examination", createdById: actor.id,
          },
          select: { id: true },
        });
        await tx.graduateStudent.update({
          where: { id: graduateStudentId },
          data: { comprehensiveExamStatus: "SCHEDULED", comprehensiveExamDate: parsed.scheduledAt, thesisStage: gs.thesisStage === "NOT_STARTED" ? "PROPOSAL_DRAFT" : gs.thesisStage },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordComprehensiveExamOutcome(graduateStudentId: string, input: { outcome: "PASSED" | "FAILED"; result?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ outcome: z.enum(["PASSED", "FAILED"]), result: z.string().optional() }).parse(input);
    const row = await withAudit(
      { action: "grad.comp.exam.outcome", entityType: "GraduateStudent", roles: [...DIR] },
      async (tx) => {
        const updated = await tx.graduateStudent.update({
          where: { id: graduateStudentId },
          data: {
            comprehensiveExamStatus: parsed.outcome === "PASSED" ? "PASSED" : "RETAKE_PENDING",
            comprehensiveExamResult: parsed.result ?? parsed.outcome,
          },
          select: { id: true },
        });
        await tx.defenseSchedule.updateMany({
          where: { graduateStudentId, defenseType: "COMPREHENSIVE_EXAM", status: "SCHEDULED" },
          data: { status: "COMPLETED", outcome: parsed.outcome === "PASSED" ? "PASSED" : "FAILED", outcomeRecordedAt: new Date() },
        });
        return { entityId: graduateStudentId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

async function resolveGradStudentId(actorId: string, role: string): Promise<string> {
  const me = await prisma.user.findUnique({ where: { id: actorId }, select: { linkedStudentId: true } }).catch(() => null);
  if (!me?.linkedStudentId) throw coded("NO_STUDENT_RECORD", 422, "No linked student record.");
  void role;
  return me.linkedStudentId;
}

export async function submitThesisProposal(graduateStudentId: string, input: unknown): Promise<ActionResult<{ id: string; version: number }>> {
  try {
    const actor = await requireUser();
    const data = thesisProposalCreateSchema.parse(input);
    const gs = await prisma.graduateStudent.findUniqueOrThrow({ where: { id: graduateStudentId } });
    const studentId = await resolveGradStudentId(actor.id, actor.role);
    if (gs.studentId !== studentId && !["ADMIN", "GRADUATE_STUDIES_DIRECTOR"].includes(actor.role)) {
      throw coded("FORBIDDEN", 403, "Proposals may only be submitted by the graduate student (or Director).");
    }
    const latest = await prisma.thesisProposal.findMany({
      where: { graduateStudentId }, orderBy: { version: "desc" }, take: 1, select: { version: true },
    });
    const version = (latest[0]?.version ?? 0) + 1;
    const row = await withAudit(
      { action: "grad.proposal.submit", entityType: "ThesisProposal", roles: ["ADMIN", "GRADUATE_STUDIES_DIRECTOR", "STUDENT"] },
      async (tx) => {
        const created = await tx.thesisProposal.create({
          data: {
            graduateStudentId, title: data.title, abstract: data.abstract,
            keywordsJson: (data.keywords ?? null) as never, researchArea: data.researchArea ?? null,
            methodologySummary: data.methodologySummary ?? null, proposalBlobUrl: data.proposalBlobUrl,
            status: "SUBMITTED", submittedAt: new Date(), version,
          },
          select: { id: true },
        });
        await tx.graduateStudent.update({
          where: { id: graduateStudentId },
          data: { thesisStage: ["NOT_STARTED", "PROPOSAL_DRAFT"].includes(gs.thesisStage) ? "PROPOSAL_DRAFT" : gs.thesisStage },
        });
        return { entityId: created.id, value: { id: created.id, version } };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function reviewThesisProposal(proposalId: string, input: { status: string; reviewNotes?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const parsed = z.object({
      status: z.enum(["UNDER_REVIEW", "REVISIONS_REQUESTED", "REJECTED"]),
      reviewNotes: z.string().optional(),
    }).parse(input);
    const proposal = await prisma.thesisProposal.findUniqueOrThrow({
      where: { id: proposalId },
      include: { graduateStudent: { select: { adviserId: true } } },
    });
    const faculty = await prisma.faculty.findFirst({ where: { userId: actor.id }, select: { id: true } }).catch(() => null);
    const isAdviser = faculty && proposal.graduateStudent.adviserId === faculty.id;
    if (!isAdviser && !["ADMIN", "GRADUATE_STUDIES_DIRECTOR"].includes(actor.role)) {
      throw coded("FORBIDDEN", 403, "Only the adviser or Director may review proposals.");
    }
    const row = await withAudit(
      { action: "grad.proposal.review", entityType: "ThesisProposal", roles: ["ADMIN", "GRADUATE_STUDIES_DIRECTOR", "THESIS_ADVISOR", "FACULTY"] },
      async (tx) => {
        const updated = await tx.thesisProposal.update({
          where: { id: proposalId },
          data: { status: parsed.status, reviewNotes: parsed.reviewNotes ?? null, reviewedAt: new Date(), reviewedById: actor.id },
          select: { id: true },
        });
        return { entityId: proposalId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function approveThesisProposal(proposalId: string, input: { approvalNotes?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "grad.proposal.approve", entityType: "ThesisProposal", roles: [...DIR] },
      async (tx, actor) => {
        const proposal = await tx.thesisProposal.findUniqueOrThrow({ where: { id: proposalId } });
        const updated = await tx.thesisProposal.update({
          where: { id: proposalId },
          data: { status: "APPROVED", approvedAt: new Date(), approvedById: actor.id, approvalNotes: input.approvalNotes ?? null },
          select: { id: true },
        });
        await tx.graduateStudent.update({
          where: { id: proposal.graduateStudentId },
          data: { thesisStage: "PROPOSAL_APPROVED" },
        });
        return { entityId: proposalId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function createThesis(graduateStudentId: string, input: { proposalId?: string; title: string; abstract: string; keywords?: string[] }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({
      proposalId: z.string().optional(), title: z.string().min(1), abstract: z.string().min(1),
      keywords: z.array(z.string()).optional(),
    }).parse(input);
    const row = await withAudit(
      { action: "grad.thesis.create", entityType: "Thesis", roles: [...DIR] },
      async (tx) => {
        const created = await tx.thesis.create({
          data: {
            graduateStudentId, proposalId: parsed.proposalId ?? null,
            title: parsed.title, abstract: parsed.abstract,
            keywordsJson: (parsed.keywords ?? null) as never,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateThesis(thesisId: string, input: { title?: string; abstract?: string; manuscriptBlobUrl?: string; boundCopiesSubmitted?: number; digitalCopiesSubmitted?: number }): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const parsed = z.object({
      title: z.string().optional(), abstract: z.string().optional(), manuscriptBlobUrl: z.string().optional(),
      boundCopiesSubmitted: z.coerce.number().int().min(0).optional(),
      digitalCopiesSubmitted: z.coerce.number().int().min(0).optional(),
    }).parse(input);
    const thesis = await prisma.thesis.findUniqueOrThrow({ where: { id: thesisId }, include: { graduateStudent: { select: { adviserId: true, studentId: true } } } });
    const faculty = await prisma.faculty.findFirst({ where: { userId: actor.id }, select: { id: true } }).catch(() => null);
    const isAdviser = faculty && thesis.graduateStudent.adviserId === faculty.id;
    const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } }).catch(() => null);
    const isStudent = me?.linkedStudentId === thesis.graduateStudent.studentId;
    if (!isAdviser && !isStudent && !["ADMIN", "GRADUATE_STUDIES_DIRECTOR"].includes(actor.role)) {
      throw coded("FORBIDDEN", 403, "Only the student, adviser, or Director may update the thesis.");
    }
    const row = await withAudit(
      { action: "grad.thesis.update", entityType: "Thesis", roles: ["ADMIN", "GRADUATE_STUDIES_DIRECTOR", "THESIS_ADVISOR", "FACULTY", "STUDENT"] },
      async (tx) => {
        const updated = await tx.thesis.update({
          where: { id: thesisId },
          data: {
            ...(parsed.title !== undefined ? { title: parsed.title } : {}),
            ...(parsed.abstract !== undefined ? { abstract: parsed.abstract } : {}),
            ...(parsed.manuscriptBlobUrl !== undefined ? { manuscriptBlobUrl: parsed.manuscriptBlobUrl } : {}),
            ...(parsed.boundCopiesSubmitted !== undefined ? { boundCopiesSubmitted: parsed.boundCopiesSubmitted } : {}),
            ...(parsed.digitalCopiesSubmitted !== undefined ? { digitalCopiesSubmitted: parsed.digitalCopiesSubmitted } : {}),
          },
          select: { id: true },
        });
        return { entityId: thesisId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function assignThesisPanel(thesisId: string, panelistsJson: { facultyId: string; role: string }[]): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.array(z.object({
      facultyId: z.string(), role: z.enum(["ADVISER", "PANEL_CHAIR", "PANEL_MEMBER", "EXTERNAL_REVIEWER"]),
    })).min(1).parse(panelistsJson);
    const row = await withAudit(
      { action: "grad.thesis.panel.assign", entityType: "Thesis", roles: [...DIR] },
      async (tx) => {
        for (const p of parsed) {
          await tx.defensePanelMember.upsert({
            where: { thesisId_facultyId_role: { thesisId, facultyId: p.facultyId, role: p.role } },
            update: {},
            create: { thesisId, facultyId: p.facultyId, role: p.role },
          });
        }
        return { entityId: thesisId, value: { id: thesisId } };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function scheduleDefense(graduateStudentId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const data = defenseScheduleSchema.parse(input);
    const gs = await prisma.graduateStudent.findUniqueOrThrow({ where: { id: graduateStudentId } });
    const faculty = await prisma.faculty.findFirst({ where: { userId: actor.id }, select: { id: true } }).catch(() => null);
    const isAdviser = faculty && gs.adviserId === faculty.id;
    if (!isAdviser && !["ADMIN", "GRADUATE_STUDIES_DIRECTOR"].includes(actor.role)) {
      throw coded("FORBIDDEN", 403, "Only the Director or adviser may schedule defenses.");
    }
    // Validate panelists are thesis advisors; chair must not be the adviser.
    for (const p of data.panelistsJson) {
      const f = await prisma.faculty.findUnique({ where: { id: p.facultyId }, select: { isThesisAdvisor: true } }).catch(() => null);
      if (f && !f.isThesisAdvisor && p.role !== "EXTERNAL_REVIEWER") {
        return { ok: false, error: { code: "PANELIST_NOT_ADVISOR", status: 422, message: `Panelist ${p.name} is not flagged as thesis advisor.` } };
      }
      if (p.role === "PANEL_CHAIR" && gs.adviserId === p.facultyId) {
        return { ok: false, error: { code: "CHAIR_IS_ADVISER", status: 422, message: "Panel chair must not be the student's adviser." } };
      }
    }
    const titleAtTime = gs.thesisStage === "PROPOSAL_APPROVED" || data.thesisId ? "Thesis Defense" : "Proposal Defense";
    const row = await withAudit(
      { action: "grad.defense.schedule", entityType: "DefenseSchedule", roles: ["ADMIN", "GRADUATE_STUDIES_DIRECTOR", "THESIS_ADVISOR", "FACULTY"] },
      async (tx) => {
        const created = await tx.defenseSchedule.create({
          data: {
            graduateStudentId, thesisId: data.thesisId ?? null,
            defenseType: data.defenseType, scheduledAt: data.scheduledAt,
            durationMinutes: data.durationMinutes, venue: data.venue ?? null,
            mode: data.mode, meetingUrl: data.meetingUrl ?? null,
            panelistsJson: data.panelistsJson as never,
            titleAtTime, createdById: actor.id,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordDefenseOutcome(defenseScheduleId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const data = defenseOutcomeSchema.parse(input);
    const defense = await prisma.defenseSchedule.findUniqueOrThrow({ where: { id: defenseScheduleId } });
    const chairFaculty = await prisma.faculty.findFirst({ where: { userId: actor.id }, select: { id: true } }).catch(() => null);
    const isChair = ((defense.panelistsJson as { facultyId?: string; role?: string }[] | null) ?? [])
      .some((p) => p.role === "PANEL_CHAIR" && chairFaculty && p.facultyId === chairFaculty.id);
    if (!isChair && !["ADMIN", "GRADUATE_STUDIES_DIRECTOR"].includes(actor.role)) {
      throw coded("FORBIDDEN", 403, "Only the panel chair or Director may record outcomes.");
    }
    const row = await prisma.$transaction(async (tx) => {
      const updated = await tx.defenseSchedule.update({
        where: { id: defenseScheduleId },
        data: {
          status: "COMPLETED", outcome: data.outcome,
          outcomeNotes: data.outcomeNotes ?? null,
          outcomeRecordedAt: new Date(), outcomeRecordedById: actor.id,
        },
        select: { id: true },
      });
      if (defense.thesisId) {
        const thesisStatus = data.outcome === "PASSED" ? "FINAL_DEFENSE_PASSED"
          : data.outcome === "PASSED_WITH_REVISIONS" ? "REVISIONS_REQUIRED"
          : data.outcome === "FAILED" ? "REJECTED" : "IN_PROGRESS";
        await tx.thesis.update({ where: { id: defense.thesisId }, data: { status: thesisStatus } });
      }
      const stage = defense.defenseType === "PROPOSAL"
        ? (data.outcome === "PASSED" || data.outcome === "PASSED_WITH_REVISIONS" ? "PROPOSAL_DEFENDED" : undefined)
        : data.outcome === "PASSED_WITH_REVISIONS" ? "REVISIONS_FINAL"
        : data.outcome === "PASSED" ? "SUBMITTED_FOR_BINDING"
        : undefined;
      if (stage) {
        await tx.graduateStudent.update({ where: { id: defense.graduateStudentId }, data: { thesisStage: stage } });
      }
      await writeAudit({
        actorId: actor.id, action: "grad.defense.outcome", entityType: "DefenseSchedule", entityId: defenseScheduleId, tx,
        after: { outcome: data.outcome, defenseType: defense.defenseType },
      });
      return updated;
    });
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function submitRevisedThesis(thesisId: string, input: { manuscriptBlobUrl: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ manuscriptBlobUrl: z.string().min(1) }).parse(input);
    const row = await withAudit(
      { action: "grad.thesis.revise", entityType: "Thesis", roles: ["STUDENT", "ADMIN", "GRADUATE_STUDIES_DIRECTOR"] },
      async (tx) => {
        const updated = await tx.thesis.update({
          where: { id: thesisId },
          data: { manuscriptBlobUrl: parsed.manuscriptBlobUrl, status: "REVISIONS_SUBMITTED" },
          select: { id: true },
        });
        return { entityId: thesisId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function acceptFinalThesis(thesisId: string, input: { finalGrade: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ finalGrade: z.string().trim().min(1) }).parse(input);
    const thesis = await prisma.thesis.findUniqueOrThrow({ where: { id: thesisId } });
    if (!["FINAL_DEFENSE_PASSED", "REVISIONS_SUBMITTED", "REVISIONS_REQUIRED"].includes(thesis.status)) {
      return { ok: false, error: { code: "DEFENSE_NOT_PASSED", status: 409, message: `Thesis must have passed defense before acceptance (status ${thesis.status}).` } };
    }
    const row = await withAudit(
      { action: "grad.thesis.accept", entityType: "Thesis", roles: [...DIR] },
      async (tx, actor) => {
        const updated = await tx.thesis.update({
          where: { id: thesisId },
          data: { status: "ACCEPTED", finalGrade: parsed.finalGrade, gradeRecordedAt: new Date(), gradeRecordedById: actor.id },
          select: { id: true },
        });
        return { entityId: thesisId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function submitForBinding(thesisId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const thesis = await prisma.thesis.findUniqueOrThrow({ where: { id: thesisId } });
    if (thesis.boundCopiesSubmitted < thesis.boundCopiesRequired || thesis.digitalCopiesSubmitted < 1) {
      return { ok: false, error: { code: "COPIES_INCOMPLETE", status: 422, message: `Bound copies ${thesis.boundCopiesSubmitted}/${thesis.boundCopiesRequired}, digital ${thesis.digitalCopiesSubmitted}/1.` } };
    }
    const row = await withAudit(
      { action: "grad.thesis.binding", entityType: "Thesis", roles: ["STUDENT", "ADMIN", "GRADUATE_STUDIES_DIRECTOR"] },
      async (tx) => {
        const updated = await tx.thesis.update({
          where: { id: thesisId },
          data: { status: "FOR_BINDING" },
          select: { id: true },
        });
        return { entityId: thesisId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function markThesisCompleted(thesisId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const thesis = await prisma.thesis.findUniqueOrThrow({
      where: { id: thesisId },
      include: { graduateStudent: { include: { graduateProgram: true } } },
    });
    const program = thesis.graduateStudent.graduateProgram;
    if (program.publicationRequirement) {
      const verified = await prisma.publication.count({
        where: { graduateStudentId: thesis.graduateStudentId, status: { in: ["ACCEPTED", "PUBLISHED"] } },
      });
      if (verified < 1) {
        return { ok: false, error: { code: "PUBLICATION_REQUIRED", status: 422, message: `Program requires: ${program.publicationRequirement} — no verified publication on record.` } };
      }
    }
    const row = await withAudit(
      { action: "grad.thesis.complete", entityType: "Thesis", roles: [...DIR] },
      async (tx) => {
        const updated = await tx.thesis.update({
          where: { id: thesisId },
          data: { status: "COMPLETED" },
          select: { id: true },
        });
        await tx.graduateStudent.update({
          where: { id: thesis.graduateStudentId },
          data: { thesisStage: "COMPLETED" },
        });
        return { entityId: thesisId, value: updated };
      },
    );
    revalidateTag("grad-studies-summary", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordPublication(graduateStudentId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const data = publicationSchema.parse(input);
    const row = await withAudit(
      { action: "grad.publication.record", entityType: "Publication", roles: ["ADMIN", "GRADUATE_STUDIES_DIRECTOR", "STUDENT"] },
      async (tx) => {
        const created = await tx.publication.create({
          data: {
            graduateStudentId, title: data.title, venue: data.venue, venueType: data.venueType,
            issnOrIsbn: data.issnOrIsbn ?? null, doi: data.doi ?? null,
            publicationDate: data.publicationDate, authorsJson: data.authorsJson as never,
            abstract: data.abstract ?? null, proofBlobUrl: data.proofBlobUrl ?? null,
            indexation: data.indexation ?? null,
          },
          select: { id: true },
        });
        void actor;
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function verifyPublication(publicationId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "grad.publication.verify", entityType: "Publication", roles: [...DIR] },
      async (tx, actor) => {
        const updated = await tx.publication.update({
          where: { id: publicationId },
          data: { status: "PUBLISHED", verifiedAt: new Date(), verifiedById: actor.id },
          select: { id: true },
        });
        return { entityId: publicationId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function grantResidencyExtension(graduateStudentId: string, input: { newExpiry: string; reason: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ newExpiry: z.coerce.date(), reason: z.string().trim().min(1) }).parse(input);
    const gs = await prisma.graduateStudent.findUniqueOrThrow({ where: { id: graduateStudentId } });
    const existing = (gs.extensionsJson as unknown[] | null) ?? [];
    const row = await withAudit(
      { action: "grad.residency.extend", entityType: "GraduateStudent", roles: [...DIR] },
      async (tx, actor) => {
        const updated = await tx.graduateStudent.update({
          where: { id: graduateStudentId },
          data: {
            residencyExpiresAt: parsed.newExpiry,
            extensionsJson: [...existing, { grantedAt: new Date().toISOString(), newExpiry: parsed.newExpiry.toISOString(), reason: parsed.reason, approvedBy: actor.id }] as never,
          },
          select: { id: true },
        });
        return { entityId: graduateStudentId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/**
 * Graduate-path validation for Phase 7 submitGraduationApplication (spec §4):
 * comprehensive passed, thesis COMPLETED (or non-thesis track w/ publication),
 * residency unexpired, publications verified. Distinct from undergrad audit path.
 */
export async function validateGraduateGraduation(studentId: string): Promise<{ ok: boolean; errors: string[] }> {
  const gs = await prisma.graduateStudent.findUnique({
    where: { studentId },
    include: { graduateProgram: true },
  }).catch(() => null);
  if (!gs) return { ok: true, errors: [] }; // not a graduate student — undergrad path applies
  const errors: string[] = [];
  if (gs.graduateProgram.comprehensiveExamRequired && gs.comprehensiveExamStatus !== "PASSED") {
    errors.push(`Comprehensive exam not passed (current: ${gs.comprehensiveExamStatus}).`);
  }
  const nonThesis = gs.track === "Non-Thesis";
  if (gs.graduateProgram.thesisRequired && !nonThesis && gs.thesisStage !== "COMPLETED") {
    errors.push(`Thesis not completed (stage: ${gs.thesisStage}).`);
  }
  if (gs.residencyExpiresAt && gs.residencyExpiresAt < new Date()) {
    errors.push("Residency expired — extension required.");
  }
  if (gs.graduateProgram.publicationRequirement) {
    const verified = await prisma.publication.count({
      where: { graduateStudentId: gs.id, status: { in: ["ACCEPTED", "PUBLISHED"] } },
    });
    if (verified < 1) errors.push(`Publication requirement unmet: ${gs.graduateProgram.publicationRequirement}.`);
  }
  if (errors.length) {
    await writeAudit({
      actorId: null, action: "grad.graduation.check", entityType: "GraduateStudent", entityId: gs.id,
      after: { studentId, errors },
    }).catch(() => undefined);
  }
  return { ok: errors.length === 0, errors };
}
