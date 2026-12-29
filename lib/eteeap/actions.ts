"use server";

import { createHash, randomBytes, sign as cryptoSign } from "node:crypto";
import { z } from "zod";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { createStudentFromConversion } from "@/lib/sis/actions";
import { storeFile } from "@/lib/admissions/storage";
import { getActiveSigningKey } from "@/lib/signatures/keys";
import {
  eteeapApplicationSchema, eteeapAssessmentSchema, eteeapDecisionSchema, eteeapEquivalencyAssessSchema,
  eteeapEquivalencySchema, eteeapMinExperienceYears, eteeapPanelDeliberationSchema,
} from "@/lib/continuing/schemas";
import { CE_ADMIN_ROLES, nextSequence, notifyByEmail, pad5, type ActionResult } from "@/lib/continuing/shared";
import { notify, notifyStudent } from "@/lib/notifications/send";
import { revalidateTag } from "next/cache";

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

const CE = [...CE_ADMIN_ROLES] as const;
const HIGH_SCHOOL_LEVELS = ["HIGH_SCHOOL", "SHS", "SENIOR_HIGH_SCHOOL", "SECONDARY"];

async function signedPdfFile(pathname: string, lines: string[], actorId: string, documentId: string, verificationCode?: string): Promise<string> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595, 842]);
  let y = 780;
  const line = (text: string, size = 12, f = font) => { page.drawText(text.slice(0, 115), { x: 50, y, size, font: f, color: rgb(0.1, 0.1, 0.1) }); y -= size + 8; };
  line(process.env.INSTITUTION_NAME ?? "University Registrar", 16, bold);
  y -= 16;
  for (const [i, text] of lines.entries()) line(text, i === 0 ? 15 : 12, i === 0 ? bold : font);
  const key = getActiveSigningKey();
  doc.setTitle(lines[0] ?? "ETEEAP Document");
  doc.setAuthor("University Registrar");
  doc.setKeywords([`signature-kid:${key.kid}`, ...(verificationCode ? [`verification:${verificationCode}`] : [])]);
  const bytes = await doc.save();
  const documentHash = createHash("sha256").update(bytes).digest("hex");
  const signatureValue = cryptoSign(null, Buffer.from(documentHash, "hex"), key.privateKey).toString("base64");
  const url = await storeFile(pathname, bytes, "application/pdf");
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  await prisma.digitalSignature.create({
    data: {
      documentKind: "CERTIFICATE",
      documentId,
      signerId: actorId,
      signerRole: "CE_ADMINISTRATOR",
      signatureMethod: "ED25519",
      publicKeyJwkJson: key.publicJwk as never,
      signatureValue,
      documentHash,
      chainAnchor: key.kid,
      verificationUrl: verificationCode ? `${base}/verify-doc/${verificationCode}` : `${base}/eteeap`,
    },
  }).catch(() => undefined);
  return url;
}

export async function submitETEEAPApplication(input: unknown): Promise<ActionResult<{ id: string; applicationNumber: string }>> {
  try {
    const data = eteeapApplicationSchema.parse(input);
    const min = eteeapMinExperienceYears();
    if (data.yearsOfWorkExperience < min) {
      return { ok: false, error: { code: "ETEEAP_MIN_EXPERIENCE_REQUIRED", status: 422, message: `CHED requires at least ${min} years of work experience (ETEEAP_MIN_EXPERIENCE_YEARS). No admin override exists in-system.` } };
    }
    const levels = data.priorEducationJson.map((e) => e.level.toUpperCase());
    if (!levels.some((l) => HIGH_SCHOOL_LEVELS.includes(l))) {
      return { ok: false, error: { code: "PRIOR_EDUCATION_REQUIRED", status: 422, message: "priorEducationJson must include high school / senior high school completion." } };
    }
    const curriculum = await prisma.curriculum.findUnique({ where: { id: data.targetCurriculumId }, select: { isActive: true, program: true, version: true } });
    if (!curriculum?.isActive) {
      return { ok: false, error: { code: "CURRICULUM_NOT_ACTIVE", status: 422, message: "targetCurriculumId must reference an active curriculum." } };
    }
    const actor = await requireUser().catch(() => null);
    const year = new Date().getFullYear();
    const row = await prisma.$transaction(async (tx) => {
      const seq = await nextSequence(tx, `eteeap-${year}`);
      const applicationNumber = `ETEEAP-${year}-${pad5(seq)}`;
      const created = await tx.eTEEAPApplication.create({
        data: {
          applicantName: data.applicantName, applicantEmail: data.applicantEmail,
          applicantPhone: data.applicantPhone ?? null, dateOfBirth: data.dateOfBirth,
          address: data.address ?? null, ceStudentId: data.ceStudentId ?? null,
          applicationNumber, targetProgram: data.targetProgram, targetCurriculumId: data.targetCurriculumId,
          currentJobTitle: data.currentJobTitle, currentEmployer: data.currentEmployer,
          yearsOfWorkExperience: data.yearsOfWorkExperience,
          priorEducationJson: data.priorEducationJson as never,
          professionalCertificationsJson: (data.professionalCertificationsJson ?? null) as never,
          priorLearningSummary: data.priorLearningSummary,
          portfolioBlobUrl: data.portfolioBlobUrl ?? null,
        },
        select: { id: true, applicationNumber: true },
      });
      await writeAudit({
        actorId: actor?.id ?? null,
        action: "eteeap.application.submit",
        entityType: "ETEEAPApplication",
        entityId: created.id,
        tx,
        after: { ...created, applicantEmail: data.applicantEmail, targetProgram: data.targetProgram, yearsOfWorkExperience: data.yearsOfWorkExperience, actorKind: actor ? "STAFF" : "PUBLIC" },
      });
      return created;
    });
    const admins = await prisma.user.findMany({ where: { role: { in: [...CE] } }, select: { id: true } });
    for (const a of admins) {
      await notify({ recipientId: a.id, type: "eteeap.application.submitted", title: "New ETEEAP application", body: `${data.applicantName} submitted ${row.applicationNumber} for ${data.targetProgram}.`, linkUrl: `/eteeap/applications/${row.id}` }).catch(() => undefined);
    }
    await notifyByEmail(data.applicantEmail, { type: "eteeap.application.submitted", title: "ETEEAP application received", body: `Your application ${row.applicationNumber} was received. Track it at /eteeap/${row.applicationNumber}.` }).catch(() => undefined);
    revalidateTag("eteeap-throughput", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function reviewApplication(applicationId: string, input: { status: "DOCUMENT_REVIEW" | "ASSESSMENT_SCHEDULED" | "REJECTED"; reviewNotes?: string }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ status: z.enum(["DOCUMENT_REVIEW", "ASSESSMENT_SCHEDULED", "REJECTED"]), reviewNotes: z.string().trim().optional() }).parse(input);
    const row = await withAudit(
      { action: "eteeap.application.review", entityType: "ETEEAPApplication", roles: [...CE] },
      async (tx, actor) => {
        const updated = await tx.eTEEAPApplication.update({
          where: { id: applicationId },
          data: { status: parsed.status, reviewedById: actor.id, reviewedAt: new Date(), reviewNotes: parsed.reviewNotes ?? null },
          select: { id: true, applicantEmail: true },
        });
        return { entityId: applicationId, value: { id: updated.id } };
      },
    );
    revalidateTag("eteeap-throughput", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function appointAssessmentPanel(applicationId: string, facultyIds: string[]): Promise<ActionResult<{ id: string; panelSize: number }>> {
  try {
    const ids = z.array(z.string().min(1)).min(3, "ETEEAP panel requires at least 3 assessors.").parse(facultyIds);
    const row = await withAudit(
      { action: "eteeap.panel.appoint", entityType: "ETEEAPApplication", roles: [...CE] },
      async (tx) => {
        const faculty = await tx.faculty.findMany({ where: { id: { in: ids } }, select: { id: true, isEteeapAssessor: true } });
        const missing = ids.filter((id) => !faculty.some((f) => f.id === id));
        const notAssessor = faculty.filter((f) => !f.isEteeapAssessor);
        if (missing.length) throw coded("FACULTY_NOT_FOUND", 422, `Unknown faculty id(s): ${missing.join(", ")}`);
        if (notAssessor.length) throw coded("ETEEAP_ASSESSOR_REQUIRED", 422, "Every panelist must be flagged isEteeapAssessor = true.");
        const updated = await tx.eTEEAPApplication.update({
          where: { id: applicationId },
          data: { assessmentPanelIdsJson: ids as never },
          select: { id: true },
        });
        return { entityId: applicationId, value: { id: updated.id, panelSize: ids.length } };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

const scheduleItem = z.object({
  type: z.enum(["PORTFOLIO_REVIEW", "INTERVIEW", "WRITTEN_EXAM", "PRACTICAL_DEMONSTRATION", "SUPERVISED_SITE_VISIT"]),
  assessorId: z.string().min(1),
  date: z.coerce.date(),
  venue: z.string().trim().optional(),
  mode: z.enum(["IN_PERSON", "VIDEO_CALL", "HYBRID"]).default("IN_PERSON"),
});
export async function scheduleAssessment(applicationId: string, input: { assessments: z.infer<typeof scheduleItem>[] }): Promise<ActionResult<{ scheduled: number }>> {
  try {
    const parsed = z.object({ assessments: z.array(scheduleItem).min(1) }).parse(input);
    const app = await prisma.eTEEAPApplication.findUniqueOrThrow({ where: { id: applicationId } });
    const row = await withAudit(
      { action: "eteeap.assessment.schedule", entityType: "ETEEAPApplication", roles: [...CE] },
      async (tx) => {
        for (const a of parsed.assessments) {
          await tx.eTEEAPAssessment.create({
            data: {
              applicationId, assessmentType: a.type, assessorId: a.assessorId,
              assessmentDate: a.date, venue: a.venue ?? null, mode: a.mode,
              evidenceReviewedJson: [] as never, assessmentNotes: "Scheduled — pending assessment.",
            },
          });
        }
        await tx.eTEEAPApplication.update({
          where: { id: applicationId },
          data: { status: "ASSESSMENT_SCHEDULED", assessmentScheduledAt: parsed.assessments.reduce((m, a) => (a.date < m ? a.date : m), parsed.assessments[0]!.date) },
        });
        return { entityId: applicationId, value: { scheduled: parsed.assessments.length } };
      },
    );
    await notifyByEmail(app.applicantEmail, { type: "eteeap.assessment.scheduled", title: "ETEEAP assessments scheduled", body: `${parsed.assessments.length} assessment(s) scheduled for application ${app.applicationNumber}.`, linkUrl: `/eteeap/${app.applicationNumber}` }).catch(() => undefined);
    for (const a of parsed.assessments) {
      const faculty = await prisma.faculty.findUnique({ where: { id: a.assessorId }, select: { userId: true } }).catch(() => null);
      if (faculty?.userId) {
        await notify({ recipientId: faculty.userId, type: "eteeap.assessment.scheduled", title: "ETEEAP assessment scheduled", body: `${a.type} on ${a.date.toISOString().slice(0, 10)} for ${app.applicantName}.`, linkUrl: `/eteeap/assessments` }).catch(() => undefined);
      }
    }
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordAssessment(assessmentId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = eteeapAssessmentSchema.parse(input);
    const assessment = await prisma.eTEEAPAssessment.findUniqueOrThrow({ where: { id: assessmentId } });
    const actor = await requireUser();
    const isAdmin = (CE as readonly string[]).includes(actor.role);
    const faculty = await prisma.faculty.findUnique({ where: { id: assessment.assessorId }, select: { userId: true } }).catch(() => null);
    if (!isAdmin && faculty?.userId !== actor.id) {
      throw new ForbiddenError("Only the assigned assessor (or CE administrator) may record this assessment.");
    }
    const row = await withAudit(
      { action: "eteeap.assessment.record", entityType: "ETEEAPAssessment", roles: [...CE, "FACULTY"] },
      async (tx) => {
        const updated = await tx.eTEEAPAssessment.update({
          where: { id: assessmentId },
          data: {
            evidenceReviewedJson: data.evidenceReviewedJson as never,
            assessmentNotes: data.assessmentNotes,
            recommendations: data.recommendations ?? null,
            score: data.score ?? null,
            overallRating: data.overallRating,
            result: data.result,
            attachmentsJson: (data.attachmentsJson ?? null) as never,
          },
          select: { id: true, applicationId: true },
        });
        await tx.eTEEAPApplication.update({
          where: { id: updated.applicationId },
          data: { assessmentStartedAt: assessment.assessmentDate, assessmentCompletedAt: new Date(), status: "ASSESSMENT_IN_PROGRESS" },
        }).catch(() => undefined);
        return { entityId: assessmentId, value: { id: updated.id } };
      },
    );
    const app = await prisma.eTEEAPApplication.findUnique({ where: { id: assessment.applicationId }, select: { applicantEmail: true } });
    if (app) await notifyByEmail(app.applicantEmail, { type: "eteeap.assessment.completed", title: "ETEEAP assessment recorded", body: "An assessment result was recorded for your application.", linkUrl: "/eteeap" }).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function proposeEquivalencyEntry(applicationId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = eteeapEquivalencySchema.parse(input);
    const actor = await requireUser();
    const faculty = await prisma.faculty.findFirst({ where: { userId: actor.id }, select: { id: true, isEteeapAssessor: true } }).catch(() => null);
    const isAdmin = (CE as readonly string[]).includes(actor.role);
    if (!isAdmin && !faculty?.isEteeapAssessor) throw new ForbiddenError("Only ETEEAP assessors (or CE administrators) may propose equivalency entries.");
    let creditUnits = data.creditUnits ?? null;
    if (data.subjectId && creditUnits === null) {
      const subject = await prisma.subject.findUnique({ where: { id: data.subjectId }, select: { units: true } }).catch(() => null);
      creditUnits = subject?.units ?? null;
    }
    if (data.subjectId && data.creditUnits !== undefined && data.creditUnits !== null) {
      const subject = await prisma.subject.findUnique({ where: { id: data.subjectId }, select: { units: true } }).catch(() => null);
      if (subject && data.creditUnits > subject.units) {
        return { ok: false, error: { code: "CREDIT_UNITS_EXCEED_SUBJECT", status: 422, message: `creditUnits (${data.creditUnits}) cannot exceed the subject's units (${subject.units}); use PARTIAL assessment for partial credit.` } };
      }
    }
    const row = await withAudit(
      { action: "eteeap.equivalency.propose", entityType: "ETEEAPEquivalencyEntry", roles: [...CE, "FACULTY"] },
      async (tx) => {
        const created = await tx.eTEEAPEquivalencyEntry.create({
          data: {
            applicationId, subjectId: data.subjectId ?? null,
            equivalencyDescription: data.equivalencyDescription,
            priorLearningSource: data.priorLearningSource,
            hoursCompleted: data.hoursCompleted ?? null,
            evidenceBlobUrlsJson: (data.evidenceBlobUrlsJson ?? null) as never,
            creditUnits,
            gradeEquivalent: data.gradeEquivalent ?? null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function assessEquivalencyEntry(entryId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = eteeapEquivalencyAssessSchema.parse(input);
    const entry = await prisma.eTEEAPEquivalencyEntry.findUniqueOrThrow({ where: { id: entryId } });
    const actor = await requireUser();
    const isAdmin = (CE as readonly string[]).includes(actor.role);
    let isPanel = isAdmin;
    if (!isPanel) {
      const app = await prisma.eTEEAPApplication.findUnique({ where: { id: entry.applicationId }, select: { assessmentPanelIdsJson: true } });
      const panel = (app?.assessmentPanelIdsJson as string[] | null) ?? [];
      const faculty = await prisma.faculty.findFirst({ where: { userId: actor.id }, select: { id: true } }).catch(() => null);
      isPanel = Boolean(faculty && panel.includes(faculty.id));
    }
    if (!isPanel) throw new ForbiddenError("Only the applicant's panel or a CE administrator may assess equivalency entries.");
    const row = await withAudit(
      { action: "eteeap.equivalency.assess", entityType: "ETEEAPEquivalencyEntry", roles: [...CE, "FACULTY"] },
      async (tx) => {
        const updated = await tx.eTEEAPEquivalencyEntry.update({
          where: { id: entryId },
          data: {
            assessmentResult: data.assessmentResult,
            assessmentNotes: data.assessmentNotes ?? null,
            ...(data.creditUnits !== undefined ? { creditUnits: data.creditUnits } : {}),
            ...(data.gradeEquivalent !== undefined ? { gradeEquivalent: data.gradeEquivalent } : {}),
            approvedByPanel: data.assessmentResult === "APPROVED" || data.assessmentResult === "PARTIAL" || data.assessmentResult === "PARTIAL_CREDIT" ? data.approvedByPanel : false,
          },
          select: { id: true },
        });
        return { entityId: entryId, value: updated };
      },
    );
    if (data.assessmentResult === "APPROVED") {
      const app = await prisma.eTEEAPApplication.findUnique({ where: { id: entry.applicationId }, select: { applicantEmail: true } });
      if (app) await notifyByEmail(app.applicantEmail, { type: "eteeap.equivalency.approved", title: "ETEEAP equivalency approved", body: "One of your proposed equivalency entries was approved by the panel.", linkUrl: "/eteeap" }).catch(() => undefined);
    }
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordPanelDeliberation(applicationId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = eteeapPanelDeliberationSchema.parse(input);
    const row = await withAudit(
      { action: "eteeap.panel.deliberate", entityType: "ETEEAPPanelDeliberation", roles: [...CE] },
      async (tx, actor) => {
        const created = await tx.eTEEAPPanelDeliberation.create({
          data: {
            applicationId, deliberationDate: data.deliberationDate,
            panelMemberIdsJson: data.panelMemberIdsJson as never,
            deliberationsNotes: data.deliberationsNotes, decision: data.decision,
            approvedCredits: data.approvedCredits, rejectedCredits: data.rejectedCredits, pendingCredits: data.pendingCredits,
            nextSteps: data.nextSteps ?? null, minutesBlobUrl: data.minutesBlobUrl,
            recordedById: actor.id,
          },
          select: { id: true },
        });
        await tx.eTEEAPApplication.update({ where: { id: applicationId }, data: { status: "PANEL_DELIBERATION" } }).catch(() => undefined);
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordETEEAPDecision(applicationId: string, input: unknown): Promise<ActionResult<{ id: string; decisionLetterBlobUrl: string | null }>> {
  try {
    const data = eteeapDecisionSchema.parse(input);
    const deliberations = await prisma.eTEEAPPanelDeliberation.count({ where: { applicationId } });
    if (deliberations === 0) {
      return { ok: false, error: { code: "PANEL_DELIBERATION_REQUIRED", status: 422, message: "A panel deliberation with minutes is required before recording a decision (CHED process — no single-administrator shortcut)." } };
    }
    const app = await prisma.eTEEAPApplication.findUniqueOrThrow({ where: { id: applicationId } });
    const decisionStatus = data.decision === "REJECTED" ? "REJECTED" : data.decision === "DEFERRED" ? "DECISION_PENDING" : "APPROVED";
    let letterUrl: string | null = null;
    const row = await withAudit(
      { action: "eteeap.decision.record", entityType: "ETEEAPDecision", roles: [...CE] },
      async (tx, actor) => {
        const existing = await tx.eTEEAPDecision.findUnique({ where: { applicationId } });
        if (existing) throw coded("DECISION_ALREADY_RECORDED", 409, "An ETEEAP decision already exists for this application.");
        const created = await tx.eTEEAPDecision.create({
          data: {
            applicationId, decision: data.decision,
            approvedCredits: data.approvedCredits, remainingCredits: data.remainingCredits,
            remainingSubjectsJson: (data.remainingSubjectsJson ?? null) as never,
            conditions: data.conditions ?? null, conditionsDeadline: data.conditionsDeadline ?? null,
            decisionById: actor.id, decisionNotes: data.decisionNotes,
          },
          select: { id: true },
        });
        letterUrl = await signedPdfFile(
          `eteeap/decisions/${app.applicationNumber}.pdf`,
          [
            "ETEEAP DECISION LETTER",
            `Applicant: ${app.applicantName} (${app.applicationNumber})`,
            `Target program: ${app.targetProgram}`,
            `Decision: ${data.decision.replace(/_/g, " ")}`,
            `Approved credits: ${data.approvedCredits} · Remaining credits: ${data.remainingCredits}`,
            ...(data.conditions ? [`Conditions: ${data.conditions}`] : []),
            `Notes: ${data.decisionNotes}`,
            `Date: ${new Date().toISOString().slice(0, 10)}`,
          ],
          actor.id,
          created.id,
        );
        await tx.eTEEAPDecision.update({ where: { id: created.id }, data: { officialLetterBlobUrl: letterUrl } });
        await tx.eTEEAPApplication.update({
          where: { id: applicationId },
          data: { status: decisionStatus as never, decision: data.decision, decisionAt: new Date(), decisionById: actor.id, decisionNotes: data.decisionNotes },
        });
        return { entityId: created.id, value: { id: created.id, decisionLetterBlobUrl: letterUrl } };
      },
    );
    await notifyByEmail(app.applicantEmail, { type: "eteeap.decision.recorded", title: "ETEEAP decision recorded", body: `Decision for ${app.applicationNumber}: ${data.decision.replace(/_/g, " ")}. See your status page for details.`, linkUrl: `/eteeap/${app.applicationNumber}` }).catch(() => undefined);
    revalidateTag("eteeap-throughput", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/**
 * Convert an approved ETEEAP applicant into a degree Student via the Phase 2
 * conversion helper (never writes Student directly). Approved equivalency
 * entries become COMPLETED Enrollments + TransferCredit provenance rows.
 * remainingCredits === 0 → GRADUATED + AlumniRecord + equivalency certificate.
 * Requires lrn (12-digit) + gender in input because createStudentFromConversion
 * enforces the Phase 2 student schema (flagged deviation from optional lrn).
 */
export async function convertETEEAPApplicantToStudent(
  applicationId: string,
  input: { lrn: string; gender: "MALE" | "FEMALE" | "OTHER"; campusId?: string },
): Promise<ActionResult<{ studentId: string; studentRecordId: string; graduated: boolean }>> {
  try {
    const parsed = z.object({
      lrn: z.string().regex(/^\d{12}$/, "LRN must be exactly 12 digits."),
      gender: z.enum(["MALE", "FEMALE", "OTHER"]),
      campusId: z.string().optional(),
    }).parse(input);
    const actor = await requireRole("ADMISSIONS_OFFICER", "CE_ADMINISTRATOR", "ADMIN");
    const app = await prisma.eTEEAPApplication.findUniqueOrThrow({
      where: { id: applicationId },
      include: { decisionRecord: true, targetCurriculum: true, equivalencyEntries: { where: { assessmentResult: { in: ["APPROVED", "PARTIAL", "PARTIAL_CREDIT"] } } } },
    });
    if (!app.decisionRecord || app.decisionRecord.decision === "REJECTED" || app.decisionRecord.decision === "DEFERRED") {
      return { ok: false, error: { code: "NO_APPROVED_DECISION", status: 422, message: "Conversion requires an approved ETEEAP decision (FULL/PARTIAL_EQUIVALENCY)." } };
    }
    if (app.convertedStudentId) {
      return { ok: false, error: { code: "ALREADY_CONVERTED", status: 409, message: "This application was already converted to a Student." } };
    }
    const parts = app.applicantName.trim().split(/\s+/);
    const lastName = parts.length > 1 ? parts[parts.length - 1]! : parts[0]!;
    const firstName = parts.length > 1 ? parts.slice(0, -1).join(" ") : parts[0]!;
    const graduated = app.decisionRecord.remainingCredits === 0;
    const result = await withAudit(
      { action: "eteeap.convert", entityType: "ETEEAPApplication", roles: ["ADMISSIONS_OFFICER", "CE_ADMINISTRATOR", "ADMIN"] },
      async (tx) => {
        const curriculum = app.targetCurriculum;
        const student = await createStudentFromConversion(tx, actor.id, {
          lrn: parsed.lrn,
          firstName, lastName,
          email: app.applicantEmail,
          phone: app.applicantPhone ?? undefined,
          address: app.address ?? undefined,
          dateOfBirth: app.dateOfBirth,
          gender: parsed.gender,
          program: curriculum.program,
          curriculumVersion: curriculum.version,
          yearLevel: 1,
          status: graduated ? "GRADUATED" : "ACTIVE",
          campusId: parsed.campusId ?? null,
          convertedFromApplicationId: applicationId,
        });
        await tx.student.update({ where: { id: student.id }, data: { isEteeapStudent: true } });
        const latestTerm = await tx.term.findFirst({ orderBy: { startDate: "desc" }, select: { id: true } });
        let creditEnrollments = 0;
        for (const entry of app.equivalencyEntries) {
          await tx.transferCredit.create({
            data: {
              studentId: student.id,
              externalInstitution: "ETEEAP prior learning assessment",
              externalSubjectCode: entry.subjectId ?? "ETEEAP-CREDIT",
              externalSubjectTitle: entry.equivalencyDescription,
              externalUnits: entry.creditUnits ?? 0,
              externalGrade: entry.gradeEquivalent ?? "PASS",
              externalSchoolYear: new Date().getFullYear().toString(),
              mappedSubjectId: entry.subjectId ?? null,
              status: "APPROVED",
              evaluatedById: actor.id,
              evaluatedAt: new Date(),
              evaluationNote: `ETEEAP equivalency for ${app.applicationNumber} (source: ${entry.priorLearningSource}).`,
            },
          });
          if (entry.subjectId && latestTerm) {
            let section = await tx.section.findFirst({ where: { subjectId: entry.subjectId }, orderBy: { term: { startDate: "desc" } }, select: { id: true, termId: true } }).catch(() => null);
            if (!section) {
              // Flagged strain: Enrollment FKs require a Section; create a synthetic
              // ETEEAP-credit section in the latest term when the subject has none.
              const subject = await tx.subject.findUnique({ where: { id: entry.subjectId }, select: { code: true } });
              section = await tx.section.create({
                data: {
                  subjectId: entry.subjectId, termId: latestTerm.id,
                  sectionCode: `ETEEAP-${subject?.code ?? entry.subjectId}`,
                  scheduleJson: [] as never, capacity: 999, isActive: false,
                },
                select: { id: true, termId: true },
              });
            }
            const dupe = await tx.enrollment.findUnique({ where: { studentId_sectionId: { studentId: student.id, sectionId: section.id } } }).catch(() => null);
            if (!dupe) {
              await tx.enrollment.create({
                data: {
                  studentId: student.id, sectionId: section.id, termId: section.termId,
                  status: "COMPLETED",
                  grade: entry.gradeEquivalent ?? "PASS",
                  gradeRemarks: "ETEEAP credit",
                  gradeApproved: true,
                  createdById: actor.id, updatedById: actor.id,
                },
              });
              creditEnrollments++;
            }
          }
        }
        let alumniId: string | null = null;
        if (graduated) {
          const alumni = await tx.alumniRecord.create({
            data: {
              studentId: student.id,
              graduatedAt: new Date(),
              degreeTitle: curriculum.program,
              curriculumId: curriculum.id,
              currentEmail: app.applicantEmail,
              currentPhone: app.applicantPhone ?? null,
              employer: app.currentEmployer,
              jobTitle: app.currentJobTitle,
            },
            select: { id: true },
          });
          alumniId = alumni.id;
        }
        await tx.eTEEAPApplication.update({
          where: { id: applicationId },
          data: { status: "APPROVED", enrolledAt: new Date(), convertedStudentId: student.id },
        });
        return {
          entityId: applicationId,
          value: { studentId: student.studentId, studentRecordId: student.id, graduated, creditEnrollments, alumniId },
        };
      },
    );
    if (graduated) {
      const verificationCode = randomBytes(9).toString("base64url").slice(0, 12);
      const certUrl = await signedPdfFile(
        `eteeap/equivalency-certificates/${app.applicationNumber}.pdf`,
        [
          "ETEEAP EQUIVALENCY CERTIFICATE",
          `Awarded to ${app.applicantName}`,
          `Program: ${app.targetProgram} · Application ${app.applicationNumber}`,
          `Approved credits: ${app.decisionRecord!.approvedCredits} · Remaining: 0`,
          `Verification code: ${verificationCode}`,
        ],
        actor.id,
        result.studentRecordId,
        verificationCode,
      ).catch(() => null);
      await writeAudit({
        actorId: actor.id,
        action: "eteeap.convert",
        entityType: "ETEEAPApplication",
        entityId: applicationId,
        after: { equivalencyCertificateBlobUrl: certUrl, verificationCode },
      }).catch(() => undefined);
    }
    await notifyStudent(result.studentRecordId, {
      type: "eteeap.converted.to.student",
      title: "Welcome aboard — your student record was created",
      body: graduated ? `Your ETEEAP equivalency was converted to a graduated student record (${result.studentId}).` : `Your ETEEAP equivalency was credited (${result.studentId}); enroll in your remaining subjects.`,
      linkUrl: "/my-ce",
    }).catch(() => undefined);
    revalidateTag("eteeap-throughput", "max");
    return { ok: true, data: { studentId: result.studentId, studentRecordId: result.studentRecordId, graduated: result.graduated } };
  } catch (err) { return fail(err); }
}

export async function withdrawETEEAPApplication(applicationId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(1) }).parse({ reason });
    const actor = await requireUser();
    const app = await prisma.eTEEAPApplication.findUniqueOrThrow({ where: { id: applicationId } });
    const isAdmin = (CE as readonly string[]).includes(actor.role);
    const isApplicant = app.applicantEmail === actor.email;
    if (!isAdmin && !isApplicant) throw new ForbiddenError("Only the applicant or a CE administrator may withdraw this application.");
    const row = await withAudit(
      { action: "eteeap.withdraw", entityType: "ETEEAPApplication", roles: [...CE, "STUDENT", "ADMIN"] },
      async (tx) => {
        const updated = await tx.eTEEAPApplication.update({
          where: { id: applicationId },
          data: { status: "APPROVAL_WITHDRAWN", reviewNotes: parsed.reason },
          select: { id: true },
        });
        return { entityId: applicationId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}
