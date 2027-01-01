"use server";

import { z } from "zod";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import {
  detectDuplicateSubject,
  detectPrerequisiteGaps,
  detectScheduleConflict,
  detectUnitOverload,
  type ConflictIssue,
  type ScheduleSlotLike,
} from "@/lib/enrollment/conflicts";
import {
  enrollmentCreateSchema,
  enrollmentDropSchema,
  enrollmentWindowSchema,
  gradeSchema,
  outcomeMappingsInputSchema,
  overrideEnrollSchema,
  prerequisitesSchema,
  sectionCreateSchema,
  sectionUpdateSchema,
  subjectCreateSchema,
  subjectUpdateSchema,
  termSchema,
  termUpdateSchema,
  type EnrollmentCreateInput,
} from "@/lib/enrollment/schemas";
import type { Prisma } from "@/generated/prisma/client";
import { notifyStudent } from "@/lib/notifications/send";
import { assertNoHold } from "@/lib/holds/checks";
import { recomputeIfExists } from "@/lib/finance/actions";
import { assertProgramOfferedAtCampus } from "@/lib/governance/scope";
import { ENROLLMENT_FLOWCHART_MANAGER_ROLES } from "@/lib/enrollment/flowchart-access";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; status: number; message: string; issues?: ConflictIssue[] } };

class EnrollmentError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly issues?: ConflictIssue[],
  ) {
    super(message);
    this.name = "EnrollmentError";
  }
}

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof EnrollmentError) {
    return { ok: false, error: { code: err.code, status: 409, message: err.message, ...(err.issues ? { issues: err.issues } : {}) } };
  }
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  const mapped = toActionError(err);
  return { ok: false, error: mapped.error };
}

function invalidateEnrollmentCaches() {
  revalidateTag("dashboard-stats", "max");
  revalidateTag("obe-attainment", "max");
  revalidateTag("enrollment-summary", "max");
}

const serialize = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

// ---------- Terms ----------

export async function createTerm(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = termSchema.parse(input);
    const row = await withAudit(
      { action: "term.create", entityType: "Term", roles: ["ADMIN"] },
      async (tx) => {
        const created = await tx.term.create({ data });
        return { entityId: created.id, value: { id: created.id } };
      },
    );
    return { ok: true, data: row };
  } catch (err) {
    return fail(err);
  }
}

export async function updateTerm(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = termUpdateSchema.parse(input);
    const before = await prisma.term.findUnique({ where: { id } });
    if (!before) throw new Error("Term not found.");
    await withAudit(
      { action: "term.update", entityType: "Term", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.term.update({ where: { id }, data });
        return { entityId: id, value: { id } };
      },
    );
    return { ok: true, data: { id } };
  } catch (err) {
    return fail(err);
  }
}

export async function setActiveTerm(termId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const before = await prisma.term.findFirst({ where: { active: true } });
    const row = await withAudit(
      { action: "term.activate", entityType: "Term", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.term.updateMany({ where: { active: true }, data: { active: false } });
        await tx.term.update({ where: { id: termId }, data: { active: true } });
        return { entityId: termId, value: { id: termId } };
      },
    );
    invalidateEnrollmentCaches();
    return { ok: true, data: row };
  } catch (err) {
    return fail(err);
  }
}

// ---------- Windows ----------

export async function openEnrollmentWindow(termId: string, windowInput: unknown): Promise<ActionResult<{ termId: string }>> {
  try {
    const w = enrollmentWindowSchema.parse({ ...(windowInput as Record<string, unknown>), termId });
    const before = await prisma.enrollmentWindow.findUnique({ where: { termId } });
    await withAudit(
      { action: "enrollment.window.open", entityType: "EnrollmentWindow", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.enrollmentWindow.upsert({
          where: { termId },
          update: w,
          create: w,
        });
        await tx.term.update({
          where: { id: termId },
          data: { enrollmentOpen: true, enrollmentStart: w.opensAt, enrollmentEnd: w.closesAt },
        });
        return { entityId: termId, value: { termId } };
      },
    );
    return { ok: true, data: { termId } };
  } catch (err) {
    return fail(err);
  }
}

export async function closeEnrollmentWindow(termId: string): Promise<ActionResult<{ termId: string }>> {
  try {
    const before = await prisma.enrollmentWindow.findUnique({ where: { termId } });
    await withAudit(
      { action: "enrollment.window.close", entityType: "EnrollmentWindow", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.term.update({ where: { id: termId }, data: { enrollmentOpen: false } });
        return { entityId: termId, value: { termId } };
      },
    );
    return { ok: true, data: { termId } };
  } catch (err) {
    return fail(err);
  }
}

const enrollmentFlowchartSchema = z.object({
  enabled: z.boolean(),
  title: z.string().trim().max(80).optional(),
  note: z.string().trim().max(300).optional(),
});

/**
 * Update the student-facing enrollment flowchart for a term.
 * Managed only by Registrar and ICT staff (enforced here and in the UI).
 */
export async function updateEnrollmentFlowchart(
  termId: string,
  input: unknown,
): Promise<ActionResult<{ termId: string; enabled: boolean }>> {
  try {
    const data = enrollmentFlowchartSchema.parse(input);
    const before = await prisma.enrollmentWindow.findUnique({ where: { termId } });
    if (!before) throw new EnrollmentError("NO_WINDOW", "Open an enrollment window for this term before customizing its flowchart.");
    await withAudit(
      {
        action: "enrollment.flowchart.update",
        entityType: "EnrollmentWindow",
        roles: [...ENROLLMENT_FLOWCHART_MANAGER_ROLES],
        loadBefore: async () => before,
      },
      async (tx) => {
        await tx.enrollmentWindow.update({
          where: { termId },
          data: {
            flowchartEnabled: data.enabled,
            flowchartTitle: data.title?.trim() ? data.title.trim() : null,
            flowchartNote: data.note?.trim() ? data.note.trim() : null,
          },
        });
        return { entityId: termId, value: { termId, enabled: data.enabled } };
      },
    );
    return { ok: true, data: { termId, enabled: data.enabled } };
  } catch (err) {
    return fail(err);
  }
}

const applyScheduleOptionSchema = z.object({
  studentId: z.string().min(1),
  termId: z.string().min(1),
  sectionIds: z.array(z.string().min(1)).min(1).max(20),
});

/**
 * Registrar/ICT choice among the generated schedule options: atomically
 * replaces the student's current term enrollments with the chosen sections.
 * Validations mirror enrollCore (conflicts, duplicates, capacity, campus,
 * unit cap) minus prereq/window checks — a registrar decision overrides them.
 */
export async function applyScheduleOption(
  input: unknown,
): Promise<ActionResult<{ enrollments: unknown[] }>> {
  try {
    const data = applyScheduleOptionSchema.parse(input);
    const window = await prisma.enrollmentWindow.findUnique({ where: { termId: data.termId } });
    const cap = window?.allowOverload && window.overloadMaxUnits ? window.overloadMaxUnits : (window?.maxUnits ?? 24);

    let actingUserId = "";
    const result = await withAudit(
      {
        action: "enrollment.schedule.choose",
        entityType: "Enrollment",
        roles: [...ENROLLMENT_FLOWCHART_MANAGER_ROLES],
      },
      async (tx, actor) => {
        actingUserId = actor.id;
        const sections = await tx.section.findMany({
          where: { id: { in: data.sectionIds }, termId: data.termId, isActive: true },
          include: { subject: true },
        });
        if (sections.length !== new Set(data.sectionIds).size) {
          throw new EnrollmentError("SECTION_NOT_FOUND", "One or more sections in this schedule option were not found for this term.");
        }
        const dup = detectDuplicateSubject(
          sections.map((s) => ({ subjectId: s.subjectId, subjectCode: s.subject.code })),
          [],
        );
        if (!dup.ok) throw new EnrollmentError("DUPLICATE_SUBJECT", "This schedule option contains a duplicate subject.", dup.issues);

        const schedulable = sections.map((s) => ({
          subjectId: s.subjectId,
          subjectCode: s.subject.code,
          schedule: s.scheduleJson as unknown as ScheduleSlotLike[],
        }));
        const conflict = detectScheduleConflict(schedulable, []);
        if (!conflict.ok) {
          throw new EnrollmentError("SCHEDULE_CONFLICT", "This schedule option has a time conflict.", conflict.issues);
        }

        const totalUnits = sections.reduce((n, s) => n + s.subject.units, 0);
        if (totalUnits > cap) {
          throw new EnrollmentError("UNIT_OVERLOAD", `This schedule totals ${totalUnits} units, above the ${cap}-unit cap.`);
        }

        // Campus guard (mirrors enrollCore): mismatch needs a TransferAgreement.
        const enrollee = await tx.student.findUnique({ where: { id: data.studentId }, select: { program: true, campusId: true } });
        if (!enrollee) throw new EnrollmentError("STUDENT_NOT_FOUND", "Student not found.");
        const crossCampusSectionIds = new Set<string>();
        const programRow = await tx.program.findFirst({ where: { OR: [{ name: enrollee.program }, { code: enrollee.program }] }, select: { code: true } }).catch(() => null);
        const programCodes = [enrollee.program, programRow?.code].filter(Boolean) as string[];
        for (const section of sections) {
          const sectionCampus = section.campusId ?? null;
          if (sectionCampus && enrollee.campusId && sectionCampus !== enrollee.campusId) {
            const agreement = await tx.transferAgreement.findFirst({
              where: {
                isActive: true,
                programCode: { in: programCodes },
                partner: { kind: "INTERNAL_CAMPUS", campusId: sectionCampus as string, isActive: true },
                OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: new Date() } }],
              },
              select: { id: true },
            }).catch(() => null);
            if (!agreement) {
              throw new EnrollmentError("PROGRAM_NOT_OFFERED_AT_CAMPUS", `Section ${section.subject.code} ${section.sectionCode} is at another campus with no TransferAgreement for this program.`);
            }
            crossCampusSectionIds.add(section.id);
          }
        }

        const current = await tx.enrollment.findMany({
          where: { studentId: data.studentId, termId: data.termId, softDeleted: false, status: { in: ["ENROLLED", "PENDING"] } },
        });
        const chosenIds = new Set(data.sectionIds);
        const keptSectionIds = new Set<string>();

        // Drop current enrollments that are not part of the chosen schedule.
        for (const enr of current) {
          if (chosenIds.has(enr.sectionId)) {
            keptSectionIds.add(enr.sectionId);
            continue;
          }
          await tx.enrollment.update({
            where: { id: enr.id },
            data: { status: "DROPPED", droppedAt: new Date(), updatedById: actor.id, gradeRemarks: "Replaced by Registrar-chosen schedule" },
          });
          await tx.section.updateMany({ where: { id: enr.sectionId, enrolledCount: { gt: 0 } }, data: { enrolledCount: { decrement: 1 } } });
        }

        // Create enrollments for chosen sections not already kept.
        const created: { id: string; sectionId: string; subjectCode: string; status: string }[] = [];
        for (const section of sections) {
          if (keptSectionIds.has(section.id)) {
            created.push({ id: current.find((c) => c.sectionId === section.id)!.id, sectionId: section.id, subjectCode: section.subject.code, status: "ENROLLED" });
            continue;
          }
          const updated = await tx.section.updateMany({
            where: { id: section.id, enrolledCount: { lt: section.capacity } },
            data: { enrolledCount: { increment: 1 } },
          });
          if (updated.count === 0) throw new EnrollmentError("CAPACITY_FULL", `Section ${section.subject.code} ${section.sectionCode} is full.`);
          const row = await tx.enrollment.create({
            data: {
              studentId: data.studentId,
              sectionId: section.id,
              termId: data.termId,
              status: "ENROLLED",
              isCrossCampus: crossCampusSectionIds.has(section.id),
              createdById: actor.id,
            },
            select: { id: true, sectionId: true, status: true },
          });
          created.push({ ...row, subjectCode: section.subject.code });
        }

        return { entityId: data.studentId, value: { enrollments: created } };
      },
    );
    invalidateEnrollmentCaches();
    await recomputeIfExists(actingUserId, data.studentId, data.termId).catch(() => undefined);
    await notifyStudent(data.studentId, {
      type: "enrollment.confirmed",
      title: "Enrollment schedule finalized",
      body: `The Registrar finalized your schedule (${result.enrollments.length} section(s)) for this term.`,
      linkUrl: "/enroll",
      email: true,
    }).catch(() => undefined);
    return { ok: true, data: serialize(result) };
  } catch (err) {
    return fail(err);
  }
}

// ---------- Subjects / outcomes / prerequisites ----------

export async function createSubject(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = subjectCreateSchema.parse(input);
    const row = await withAudit(
      { action: "subject.create", entityType: "Subject", roles: ["ADMIN", "REGISTRAR"] },
      async (tx) => {
        const created = await tx.subject.create({ data });
        return { entityId: created.id, value: { id: created.id } };
      },
    );
    return { ok: true, data: row };
  } catch (err) {
    return fail(err);
  }
}

export async function updateSubject(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = subjectUpdateSchema.parse(input);
    const before = await prisma.subject.findUnique({ where: { id } });
    if (!before) throw new Error("Subject not found.");
    await withAudit(
      { action: "subject.update", entityType: "Subject", roles: ["ADMIN", "REGISTRAR"], loadBefore: async () => before },
      async (tx) => {
        await tx.subject.update({ where: { id }, data });
        return { entityId: id, value: { id } };
      },
    );
    return { ok: true, data: { id } };
  } catch (err) {
    return fail(err);
  }
}

export async function setPrerequisites(subjectId: string, prereqs: unknown): Promise<ActionResult<{ count: number }>> {
  try {
    const data = prerequisitesSchema.parse({ subjectId, prereqs });
    const before = await prisma.prerequisite.findMany({ where: { subjectId } });
    const result = await withAudit(
      { action: "subject.prerequisites.set", entityType: "Subject", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.prerequisite.deleteMany({ where: { subjectId } });
        for (const p of data.prereqs) {
          if (p.prereqSubjectId === subjectId) throw new Error("A subject cannot be its own prerequisite.");
          await tx.prerequisite.create({
            data: { subjectId, prereqSubjectId: p.prereqSubjectId, minGrade: p.minGrade ?? null, isCorequisite: p.isCorequisite },
          });
        }
        return { entityId: subjectId, value: { count: data.prereqs.length } };
      },
    );
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

export async function setOutcomeMappings(subjectId: string, mappings: unknown): Promise<ActionResult<{ count: number }>> {
  try {
    const data = outcomeMappingsInputSchema.parse({ subjectId, mappings });
    // Validate every PO code against the catalog.
    const codes = [...new Set(data.mappings.flatMap((m) => m.programOutcomes))];
    const catalog = await prisma.programOutcome.findMany({ where: { code: { in: codes } }, select: { code: true } });
    const known = new Set(catalog.map((c) => c.code));
    const unknown = codes.filter((c) => !known.has(c));
    if (unknown.length > 0) throw new Error(`Unknown program outcome code(s): ${unknown.join(", ")}`);

    const before = await prisma.subject.findUnique({ where: { id: subjectId }, select: { outcomeMappingsJson: true } });
    const result = await withAudit(
      { action: "subject.outcomes.set", entityType: "Subject", roles: ["ADMIN"], loadBefore: async () => before },
      async (tx) => {
        await tx.subject.update({ where: { id: subjectId }, data: { outcomeMappingsJson: data.mappings as Prisma.InputJsonValue } });
        return { entityId: subjectId, value: { count: data.mappings.length } };
      },
    );
    invalidateEnrollmentCaches();
    return { ok: true, data: result };
  } catch (err) {
    return fail(err);
  }
}

// ---------- Sections ----------

export async function createSection(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = sectionCreateSchema.parse(input);
    const row = await withAudit(
      { action: "section.create", entityType: "Section", roles: ["ADMIN", "REGISTRAR"] },
      async (tx) => {
        const created = await tx.section.create({ data: { ...data, scheduleJson: data.scheduleJson as Prisma.InputJsonValue } });
        return { entityId: created.id, value: { id: created.id } };
      },
    );
    return { ok: true, data: row };
  } catch (err) {
    return fail(err);
  }
}

export async function updateSection(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = sectionUpdateSchema.parse(input);
    const before = await prisma.section.findUnique({ where: { id } });
    if (!before) throw new Error("Section not found.");
    await withAudit(
      { action: "section.update", entityType: "Section", roles: ["ADMIN", "REGISTRAR"], loadBefore: async () => before },
      async (tx) => {
        await tx.section.update({
          where: { id },
          data: { ...data, ...(data.scheduleJson ? { scheduleJson: data.scheduleJson as Prisma.InputJsonValue } : {}) },
        });
        return { entityId: id, value: { id } };
      },
    );
    return { ok: true, data: { id } };
  } catch (err) {
    return fail(err);
  }
}

export async function deactivateSection(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const before = await prisma.section.findUnique({ where: { id } });
    if (!before) throw new Error("Section not found.");
    await withAudit(
      { action: "section.deactivate", entityType: "Section", roles: ["ADMIN", "REGISTRAR"], loadBefore: async () => before },
      async (tx) => {
        await tx.section.update({ where: { id }, data: { isActive: false } });
        return { entityId: id, value: { id } };
      },
    );
    return { ok: true, data: { id } };
  } catch (err) {
    return fail(err);
  }
}

// ---------- Enrollment core ----------

type EnrollOpts = { bypassWindowAndPrereqs: boolean; overrideReason?: string };

async function enrollCore(input: EnrollmentCreateInput, opts: EnrollOpts): Promise<{ enrollments: unknown[] }> {
  const actor = opts.bypassWindowAndPrereqs
    ? await requireRole("ADMIN")
    : await requireUser();

  if (!opts.bypassWindowAndPrereqs && actor.role === "STUDENT") {
    const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
    if (!me?.linkedStudentId || me.linkedStudentId !== input.studentId) {
      throw new ForbiddenError("Students may enroll only for themselves.");
    }
  }

  // Phase 7 hard gate: active BLOCKING holds block enrollment for ALL actors
  // (including Admin override — documented strain: holds outrank overrides).
  await assertNoHold(input.studentId, "enrollment");

  const result = await withAudit(
    {
      action: opts.bypassWindowAndPrereqs ? "enrollment.override" : "enrollment.create",
      entityType: "Enrollment",
      roles: opts.bypassWindowAndPrereqs ? ["ADMIN"] : actor.role === "STUDENT" ? ["STUDENT"] : ["ADMIN", "REGISTRAR"],
      loadBefore: async () => ({
        studentId: input.studentId,
        ...(opts.overrideReason ? { overrideReason: opts.overrideReason } : {}),
      }),
    },
    async (tx) => {
      const term = await tx.term.findUniqueOrThrow({ where: { id: input.termId } });
      const window = await tx.enrollmentWindow.findUnique({ where: { termId: input.termId } });
      const now = new Date();
      const staffBypass = actor.role === "ADMIN" || actor.role === "REGISTRAR";
      const windowOpen =
        !!window && term.enrollmentOpen && window.opensAt <= now && now <= window.closesAt;
      if (!opts.bypassWindowAndPrereqs && !staffBypass && !windowOpen) {
        throw new EnrollmentError("WINDOW_CLOSED", "The enrollment window is not open for this term.");
      }
      if (!term.active && !opts.bypassWindowAndPrereqs && actor.role === "STUDENT") {
        throw new EnrollmentError("WINDOW_CLOSED", "This term is not the active term.");
      }

      const sections = await tx.section.findMany({
        where: { id: { in: input.sectionIds }, termId: input.termId, isActive: true },
        include: { subject: true },
      });
      if (sections.length !== input.sectionIds.length) {
        throw new EnrollmentError("SECTION_NOT_FOUND", "One or more sections were not found for this term.");
      }

      // Phase 15: campus is an enrollment constraint. Student.campusId is the
      // enrollment campus; the section's campus must match it, and the program
      // must have an active ProgramCampusOffering there (source of truth).
      const enrollee = await tx.student.findUnique({ where: { id: input.studentId }, select: { program: true, campusId: true } });
      const crossCampusSectionIds = new Set<string>();
      if (enrollee) {
        const programRow = await tx.program.findFirst({ where: { OR: [{ name: enrollee.program }, { code: enrollee.program }] }, select: { code: true } }).catch(() => null);
        const programCodes = [enrollee.program, programRow?.code].filter(Boolean) as string[];
        for (const section of sections) {
          const sectionCampus = section.campusId ?? null;
          const isMismatch = Boolean(sectionCampus && enrollee.campusId && sectionCampus !== enrollee.campusId);
          if (isMismatch) {
            // Phase 16: cross-campus enrollment permitted with an active TransferAgreement
            // between the destination campus partner and this program.
            const agreement = await tx.transferAgreement.findFirst({
              where: {
                isActive: true,
                programCode: { in: programCodes },
                partner: { kind: "INTERNAL_CAMPUS", campusId: sectionCampus as string, isActive: true },
                OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: new Date() } }],
              },
              select: { id: true },
            }).catch(() => null);
            if (!agreement) {
              throw new EnrollmentError("PROGRAM_NOT_OFFERED_AT_CAMPUS", `Section ${section.sectionCode} is at another campus and no TransferAgreement covers this program; change the student's campus (audited admin action) or add an agreement.`);
            }
            crossCampusSectionIds.add(section.id);
            continue;
          }
          try {
            await assertProgramOfferedAtCampus(enrollee.program, sectionCampus ?? enrollee.campusId);
          } catch (err) {
            const code = (err as { code?: string }).code;
            if (code === "PROGRAM_NOT_OFFERED_AT_CAMPUS") throw new EnrollmentError("PROGRAM_NOT_OFFERED_AT_CAMPUS", (err as Error).message);
            throw err;
          }
        }
      }

      const current = await tx.enrollment.findMany({
        where: { studentId: input.studentId, termId: input.termId, softDeleted: false, status: { in: ["ENROLLED", "PENDING"] } },
        include: { section: { include: { subject: true } } },
      });

      const candidateSched = sections.map((s) => ({
        subjectId: s.subjectId,
        subjectCode: s.subject.code,
        schedule: s.scheduleJson as unknown as ScheduleSlotLike[],
      }));
      const existingSched = current.map((e) => ({
        subjectId: e.section.subjectId,
        subjectCode: e.section.subject.code,
        schedule: e.section.scheduleJson as unknown as ScheduleSlotLike[],
      }));

      const dup = detectDuplicateSubject(
        candidateSched.map((c) => ({ subjectId: c.subjectId, subjectCode: c.subjectCode })),
        existingSched.map((e) => e.subjectId),
      );
      if (!dup.ok) {
        throw new EnrollmentError("DUPLICATE_SUBJECT", `Duplicate subject: ${dup.issues[0]?.kind === "DUPLICATE_SUBJECT" ? dup.issues[0].subjectCode : ""}`, dup.issues);
      }

      const conflict = detectScheduleConflict(candidateSched, existingSched);
      if (!conflict.ok) {
        const first = conflict.issues[0];
        throw new EnrollmentError(
          "SCHEDULE_CONFLICT",
          first?.kind === "SCHEDULE_CONFLICT"
            ? `${first.subjectCode} conflicts with ${first.withSubjectCode} on ${first.day} ${first.start}–${first.end}.`
            : "Schedule conflict detected.",
          conflict.issues,
        );
      }

      const candidateUnits = sections.reduce((sum, s) => sum + s.subject.units, 0);
      const existingUnits = current.reduce((sum, e) => sum + e.section.subject.units, 0);
      const maxUnits = window?.maxUnits ?? 24;
      if (!opts.bypassWindowAndPrereqs) {
        const overload = detectUnitOverload(candidateUnits, existingUnits, maxUnits);
        if (!overload.ok) {
          const cap = window?.allowOverload && window.overloadMaxUnits ? window.overloadMaxUnits : maxUnits;
          const retry = detectUnitOverload(candidateUnits, existingUnits, cap);
          if (!retry.ok) {
            throw new EnrollmentError("UNIT_OVERLOAD", `Total units ${candidateUnits + existingUnits} exceed the maximum of ${cap}.`, overload.issues);
          }
        }
      }

      if (!opts.bypassWindowAndPrereqs) {
        const completed = await tx.enrollment.findMany({
          where: { studentId: input.studentId, status: "COMPLETED", softDeleted: false },
          include: { section: { include: { subject: true } } },
        });
        const completedRecords = completed.map((e) => ({
          subjectId: e.section.subjectId,
          subjectCode: e.section.subject.code,
          grade: e.grade,
        }));
        const prereqs = await tx.prerequisite.findMany({
          where: { subjectId: { in: sections.map((s) => s.subjectId) } },
          include: { subject: true, prereqSubject: true },
        });
        const gaps = detectPrerequisiteGaps(
          completedRecords,
          prereqs.map((p) => ({
            subjectCode: p.subject.code,
            prereqSubjectId: p.prereqSubjectId,
            prereqSubjectCode: p.prereqSubject.code,
            minGrade: p.minGrade,
            isCorequisite: p.isCorequisite,
          })),
        );
        // Corequisites are satisfied by concurrent enrollment in the same batch.
        const candidateSubjectIds = new Set(sections.map((s) => s.subjectId));
        const blocking = gaps.issues.filter(
          (i) => !(i.kind === "PREREQUISITE_UNMET" && i.isCorequisite && candidateSubjectIds.has(
            prereqs.find((p) => p.prereqSubject.code === i.missingPrereqCode)?.prereqSubjectId ?? "",
          )),
        );
        if (blocking.length > 0) {
          const first = blocking[0];
          throw new EnrollmentError(
            "PREREQUISITE_UNMET",
            first?.kind === "PREREQUISITE_UNMET"
              ? `Prerequisite unmet for ${first.subjectCode}: needs ${first.missingPrereqCode}${first.minGrade ? ` with grade ${first.minGrade}` : ""}.`
              : "A prerequisite is unmet.",
            blocking,
          );
        }
      }

      const alreadyEnrolled = await tx.enrollment.findMany({
        where: { studentId: input.studentId, sectionId: { in: input.sectionIds }, softDeleted: false, status: { in: ["ENROLLED", "PENDING"] } },
        select: { id: true },
      });
      if (alreadyEnrolled.length > 0) {
        throw new EnrollmentError("DUPLICATE_SUBJECT", "Already enrolled in one of the selected sections.");
      }

      const created: { id: string; sectionId: string; subjectCode: string; status: string }[] = [];
      for (const section of sections) {
        const updated = await tx.section.updateMany({
          where: { id: section.id, enrolledCount: { lt: section.capacity } },
          data: { enrolledCount: { increment: 1 } },
        });
        if (updated.count === 0) {
          throw new EnrollmentError("CAPACITY_FULL", `Section ${section.subject.code} ${section.sectionCode} is full.`);
        }
        const row = await tx.enrollment.create({
          data: {
            studentId: input.studentId,
            sectionId: section.id,
            termId: input.termId,
            status: "ENROLLED",
            isCrossCampus: crossCampusSectionIds.has(section.id), // Phase 16
            createdById: actor.id,
          },
          select: { id: true, sectionId: true, status: true },
        });
        created.push({ ...row, subjectCode: section.subject.code });
      }

      if (crossCampusSectionIds.size) {
        await writeAudit({
          actorId: actor.id, action: "enrollment.crosscampus.create", entityType: "Enrollment", entityId: input.studentId,
          tx, actorRole: actor.role,
          after: { enrollments: created.filter((c) => crossCampusSectionIds.has(c.sectionId)).map((c) => c.id), termId: input.termId },
        }).catch(() => undefined);
      }
      return { entityId: input.studentId, value: { enrollments: created } };
    },
  );
  invalidateEnrollmentCaches();
  // Phase 8: recompute existing assessment if one exists for this term.
  await recomputeIfExists(actor.id, input.studentId, input.termId).catch(() => undefined);
  await notifyStudent(input.studentId, {
    type: "enrollment.confirmed",
    title: "Enrollment confirmed",
    body: `You were enrolled in ${result.enrollments.length} section(s) for ${input.termId}.`,
    linkUrl: `/students/${input.studentId}?tab=enrollment`,
    email: true,
  }).catch(() => undefined);
  return serialize(result);
}

export async function enrollStudent(input: unknown): Promise<ActionResult<{ enrollments: unknown[] }>> {
  try {
    const parsed = enrollmentCreateSchema.parse(input);
    const data = await enrollCore(parsed, { bypassWindowAndPrereqs: false });
    return { ok: true, data };
  } catch (err) {
    return fail(err);
  }
}

export async function overrideEnrollStudent(input: unknown): Promise<ActionResult<{ enrollments: unknown[] }>> {
  try {
    const parsed = overrideEnrollSchema.parse(input);
    const { overrideReason, ...rest } = parsed;
    const data = await enrollCore(rest, { bypassWindowAndPrereqs: true, overrideReason });
    return { ok: true, data };
  } catch (err) {
    return fail(err);
  }
}

export async function dropEnrollment(enrollmentId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { reason: dropReason } = enrollmentDropSchema.parse({ enrollmentId, reason });
    const actor = await requireUser();
    const before = await prisma.enrollment.findUnique({
      where: { id: enrollmentId },
      include: { section: { include: { subject: true } }, term: true },
    });
    if (!before) throw new Error("Enrollment not found.");
    if (actor.role === "STUDENT") {
      const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
      if (!me?.linkedStudentId || me.linkedStudentId !== before.studentId) {
        throw new ForbiddenError("Students may drop only their own enrollments.");
      }
      const window = await prisma.enrollmentWindow.findUnique({ where: { termId: before.termId } });
      const now = new Date();
      if (!window || now > window.closesAt) {
        throw new EnrollmentError("WINDOW_CLOSED", "The enrollment window is closed; drops require staff assistance.");
      }
    }
    if (before.status === "DROPPED") throw new Error("Enrollment is already dropped.");

    await withAudit(
      {
        action: "enrollment.drop",
        entityType: "Enrollment",
        roles: actor.role === "STUDENT" ? ["STUDENT"] : ["ADMIN", "REGISTRAR"],
        loadBefore: async () => ({ id: before.id, status: before.status, sectionId: before.sectionId, reason: dropReason }),
      },
      async (tx, actor2) => {
        const updated = await tx.enrollment.update({
          where: { id: enrollmentId },
          data: { status: "DROPPED", droppedAt: new Date(), updatedById: actor2.id, gradeRemarks: dropReason },
          select: { id: true },
        });
        await tx.section.updateMany({
          where: { id: before.sectionId, enrolledCount: { gt: 0 } },
          data: { enrolledCount: { decrement: 1 } },
        });
        return { entityId: enrollmentId, value: { id: updated.id } };
      },
    );
    invalidateEnrollmentCaches();
    await recomputeIfExists(actor.id, before.studentId, before.termId).catch(() => undefined);
    await notifyStudent(before.studentId, {
      type: "enrollment.dropped",
      title: "Enrollment dropped",
      body: `Your enrollment was dropped. Reason: ${dropReason}`,
      linkUrl: `/students/${before.studentId}?tab=enrollment`,
      email: true,
    }).catch(() => undefined);
    return { ok: true, data: { id: enrollmentId } };
  } catch (err) {
    return fail(err);
  }
}

export async function setGrade(enrollmentId: string, grade: string, remarks?: string): Promise<ActionResult<{ id: string }>> {
  try {
    const data = gradeSchema.parse({ enrollmentId, grade, remarks });
    const before = await prisma.enrollment.findUnique({
      where: { id: enrollmentId },
      include: { term: true },
    });
    if (!before) throw new Error("Enrollment not found.");
    if (before.status !== "ENROLLED") throw new Error("Grades can be set only on ENROLLED enrollments.");
    if (before.term.endDate >= new Date()) throw new Error("Grades can be set only after the term has ended.");

    await withAudit(
      { action: "enrollment.grade.set", entityType: "Enrollment", roles: ["ADMIN", "REGISTRAR"], loadBefore: async () => before },
      async (tx, actor) => {
        await tx.enrollment.update({
          where: { id: enrollmentId },
          data: { grade: data.grade, gradeRemarks: data.remarks ?? null, status: "COMPLETED", gradeApproved: true, updatedById: actor.id },
        });
        return { entityId: enrollmentId, value: { id: enrollmentId, grade: data.grade } };
      },
    );
    invalidateEnrollmentCaches();
    return { ok: true, data: { id: enrollmentId } };
  } catch (err) {
    return fail(err);
  }
}

export async function getStudentEnrollments(
  studentId: string,
  termId?: string,
): Promise<ActionResult<Record<string, unknown>[]>> {
  try {
    const actor = await requireUser();
    if (actor.role === "STUDENT") {
      const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
      if (!me?.linkedStudentId || me.linkedStudentId !== studentId) {
        throw new ForbiddenError("Students may view only their own enrollments.");
      }
    }
    const rows = await prisma.enrollment.findMany({
      where: { studentId, softDeleted: false, ...(termId ? { termId } : {}) },
      orderBy: [{ term: { startDate: "desc" } }, { enrolledAt: "asc" }],
      include: { section: { include: { subject: true } }, term: true },
    });
    // Phase 6 hard gate: unapproved grades are invisible to students (staff see raw values).
    const visible = actor.role === "STUDENT"
      ? rows.map((r) => (r.gradeApproved ? r : { ...r, grade: null }))
      : rows;
    return { ok: true, data: serialize(visible) as Record<string, unknown>[] };
  } catch (err) {
    return fail(err);
  }
}

const escHtml = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Printable unofficial transcript as a standalone HTML document (Phase 4 replaces with PSD ID rendering). */
export async function getTranscriptHtml(studentId: string): Promise<ActionResult<{ html: string; filename: string }>> {
  try {
    const actor = await requireUser();
    if (actor.role === "STUDENT") {
      const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } });
      if (!me?.linkedStudentId || me.linkedStudentId !== studentId) {
        throw new ForbiddenError("Students may view only their own transcript.");
      }
    } else {
      await requireRole("ADMIN", "REGISTRAR");
    }
    const student = await prisma.student.findUniqueOrThrow({ where: { id: studentId } });
    const enrollments = await prisma.enrollment.findMany({
      where: { studentId, softDeleted: false, gradeApproved: true },
      orderBy: { enrolledAt: "asc" },
      include: { section: { include: { subject: true } }, term: true },
    });
    const byTerm = new Map<string, typeof enrollments>();
    for (const e of enrollments) byTerm.set(e.term.code, [...(byTerm.get(e.term.code) ?? []), e]);

    const sections = [...byTerm.entries()]
      .map(([termCode, rows]) => {
        const trs = rows
          .map(
            (r) =>
              `<tr><td>${escHtml(r.section.subject.code)}</td><td>${escHtml(r.section.subject.title)}</td><td>${r.section.subject.units}</td><td>${escHtml(r.grade ?? "—")}</td><td>${escHtml(r.status)}</td></tr>`,
          )
          .join("");
        return `<h2>${escHtml(termCode)}</h2><table><thead><tr><th>Code</th><th>Title</th><th>Units</th><th>Grade</th><th>Status</th></tr></thead><tbody>${trs}</tbody></table>`;
      })
      .join("");

    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Unofficial Transcript — ${escHtml(student.studentId)}</title><style>body{font-family:system-ui,sans-serif;margin:2rem}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:4px 8px;text-align:left}h2{margin-top:1.5rem}@media print{body{margin:0}}</style></head><body><h1>Unofficial Transcript</h1><p>${escHtml(student.lastName)}, ${escHtml(student.firstName)} · ${escHtml(student.studentId)} · ${escHtml(student.program)} (Year ${student.yearLevel})</p>${sections || "<p>No enrollments.</p>"}<p style="color:#666;font-size:12px">Generated ${new Date().toISOString()} — unofficial, not for official use.</p></body></html>`;
    return { ok: true, data: { html, filename: `transcript-${student.studentId}.html` } };
  } catch (err) {
    return fail(err);
  }
}

export async function getSectionRoster(sectionId: string): Promise<ActionResult<Record<string, unknown>[]>> {
  try {
    await requireRole("ADMIN", "REGISTRAR");
    const rows = await prisma.enrollment.findMany({
      where: { sectionId, softDeleted: false, status: { in: ["ENROLLED", "COMPLETED", "PENDING"] } },
      orderBy: { student: { lastName: "asc" } },
      include: { student: { select: { id: true, studentId: true, firstName: true, lastName: true, photoUrl: true } } },
    });
    return { ok: true, data: serialize(rows) as Record<string, unknown>[] };
  } catch (err) {
    return fail(err);
  }
}
