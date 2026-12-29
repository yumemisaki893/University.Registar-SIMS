"use server";

import { z } from "zod";
import { nanoid } from "nanoid";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { writeAudit } from "@/lib/audit/log";
import {
  applicantCreateSchema, applicantEducationSchema, applicantGuardianSchema,
  applicantUpdateSchema, applicationCreateSchema, applicationDocumentUploadSchema, withdrawSchema,
} from "@/lib/admissions/schemas";
import {
  assertApplicationEditable, computeApplicationCompleteness, ensureChecklistRows,
  nextApplicationNumber, snapshotApplication,
} from "@/lib/admissions/application";
import { auditApplicant, getApplicantByToken, hashToken, setApplicantSession } from "@/lib/admissions/session";
import { notifyAdmissionsQueue, notifyApplicant } from "@/lib/admissions/communications";
import { storeFile } from "@/lib/admissions/storage";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code: string; status: number; message: string } };

function fail(err: unknown): Extract<ActionResult<never>, { ok: false }> {
  if (err instanceof z.ZodError) {
    return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: err.issues[0]?.message ?? "Invalid input." } };
  }
  if (err && typeof err === "object" && "code" in err && "status" in err) {
    const e = err as { code: string; status: number; message: string };
    return { ok: false, error: { code: e.code, status: e.status, message: e.message } };
  }
  return { ok: false, error: { code: "ACTION_FAILED", status: 500, message: err instanceof Error ? err.message : "Action failed." } };
}

async function clientKey(action: string): Promise<string> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  return `applicant:${action}:${ip}`;
}

async function rateLimitFail(action: string): Promise<Extract<ActionResult<never>, { ok: false }> | null> {
  const rl = await checkRateLimit(await clientKey(action), "public");
  return rl.ok ? null : { ok: false, error: { code: "RATE_LIMITED", status: 429, message: "Too many requests. Please try again shortly." } };
}

/**
 * Public application start. NEVER leaks whether the email already exists:
 * existing emails get an "already started" email and the same response shape.
 * Note: startApplication's Zod shape must not require fields an existing
 * applicant would not re-supply (email + names + dob enough to re-issue link).
 */
const startSchema = z.object({
  email: z.email(),
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  dateOfBirth: z.coerce.date(),
  program: z.string().trim().min(1),
  cycleId: z.string().min(1),
  campaignSource: z.string().optional(),
  utm: z.record(z.string(), z.unknown()).optional(),
});

export async function startApplication(input: unknown): Promise<ActionResult<{ ok: true }>> {
  try {
    const limited = await rateLimitFail("start");
    if (limited) return limited;
    const data = startSchema.parse(input);
    const existing = await prisma.applicant.findUnique({ where: { email: data.email } });
    if (existing) {
      await notifyApplicant(existing.id, "application.magic_link_existing", {
        title: "You already started an application",
        body: "We found an existing application under this email address. Use your original link to continue — if you lost it, reply to this email and admissions will resend it.",
      });
      return { ok: true, data: { ok: true } };
    }
    const cycle = await prisma.applicationCycle.findUnique({ where: { id: data.cycleId } });
    if (!cycle || !cycle.isActive) {
      return { ok: false, error: { code: "CYCLE_CLOSED", status: 422, message: "This application cycle is not open." } };
    }
    const token = nanoid(32);
    const applicant = await prisma.$transaction(async (tx) => {
      const row = await tx.applicant.create({
        data: {
          email: data.email, firstName: data.firstName, lastName: data.lastName,
          dateOfBirth: data.dateOfBirth, gender: "OTHER", region: "—",
          applicationToken: token, tokenHash: hashToken(token),
          tokenExpiresAt: new Date(Date.now() + Number(process.env.APPLICANT_SESSION_DAYS ?? 30) * 86400000),
        },
      });
      if (data.campaignSource || data.utm) {
        await tx.applicantCampaign.create({
          data: { applicantId: row.id, source: data.campaignSource ?? "ORGANIC", utmParamsJson: (data.utm ?? {}) as never },
        });
      }
      // Draft application in the chosen program (number allocated now).
      const applicationNumber = await nextApplicationNumber(tx, cycle);
      const app = await tx.application.create({
        data: {
          applicantId: row.id, cycleId: data.cycleId, applicationNumber,
          applicantType: data.email ? "FRESHMEN" : "FRESHMEN", program: data.program, yearLevel: 1,
        },
      });
      return { applicant: row, application: app };
    });
    await ensureChecklistRows(applicant.application.id);
    await writeAudit({
      actorId: null, action: "admissions.applicant.create", entityType: "Applicant", entityId: applicant.applicant.id,
      after: { actorKind: "APPLICANT", applicationId: applicant.application.id, cycleId: data.cycleId },
    }).catch(() => undefined);
    await notifyApplicant(applicant.applicant.id, "application.started", {
      title: "Your application portal access link",
      body: "Welcome! Use the link below to complete your application. It expires in 30 days.",
    });
    return { ok: true, data: { ok: true } };
  } catch (err) {
    return fail(err);
  }
}

export async function verifyApplicationToken(token: string): Promise<ActionResult<{ applicantId: string }>> {
  try {
    const limited = await rateLimitFail("verify");
    if (limited) return limited;
    const applicant = await getApplicantByToken(token);
    if (!applicant) return { ok: false, error: { code: "NOT_FOUND", status: 404, message: "Invalid link." } };
    if (applicant.tokenExpiresAt && applicant.tokenExpiresAt < new Date()) {
      return { ok: false, error: { code: "TOKEN_EXPIRED", status: 401, message: "This link has expired. Please start again or contact admissions." } };
    }
    await setApplicantSession(token);
    return { ok: true, data: { applicantId: applicant.id } };
  } catch (err) {
    return fail(err);
  }
}

async function requireApplicant(token?: string) {
  const applicant = await getApplicantByToken(token);
  if (!applicant) {
    const e = new Error("Invalid or expired application link.");
    (e as Error & { code: string; status: number }).code = "UNAUTHORIZED";
    (e as Error & { status: number }).status = 401;
    throw e;
  }
  return applicant;
}

/** Save applicant profile + draft application targeting. Callable repeatedly pre-submission. */
const draftSchema = applicantUpdateSchema.extend({
  application: z.object({
    program: z.string().trim().min(1).optional(),
    applicantType: z.enum(["FRESHMEN", "TRANSFER", "SHIFTEE", "SECOND_DEGREE", "INTERNATIONAL", "RETURNEE", "CROSS_ENROLLEE"]).optional(),
    yearLevel: z.coerce.number().int().min(1).max(6).optional(),
  }).optional(),
});

export async function saveDraftApplication(token: string, input: unknown): Promise<ActionResult<{ applicationId: string }>> {
  try {
    const applicant = await requireApplicant(token);
    const { application: appPatch, ...data } = draftSchema.parse(input);
    const updated = await prisma.applicant.update({ where: { id: applicant.id }, data });
    const app = await prisma.application.findFirst({
      where: { applicantId: applicant.id, status: { in: ["DRAFT"] } },
      orderBy: { createdAt: "desc" },
    });
    if (app) {
      assertApplicationEditable(app.status);
      if (appPatch) {
        await prisma.application.update({ where: { id: app.id }, data: appPatch });
        await ensureChecklistRows(app.id);
      }
    }
    await auditApplicant(token, "admissions.applicant.update", "Applicant", applicant.id, { fields: Object.keys(data) });
    return { ok: true, data: { applicationId: app?.id ?? updated.id } };
  } catch (err) {
    return fail(err);
  }
}

export async function saveApplicantEducation(token: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const applicant = await requireApplicant(token);
    const data = applicantEducationSchema.parse(input);
    const row = await prisma.applicantEducation.create({ data: { ...data, applicantId: applicant.id } });
    await auditApplicant(token, "application.update", "ApplicantEducation", row.id, { level: data.level });
    return { ok: true, data: { id: row.id } };
  } catch (err) { return fail(err); }
}

export async function saveApplicantGuardian(token: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const applicant = await requireApplicant(token);
    const data = applicantGuardianSchema.parse(input);
    const row = await prisma.applicantGuardian.create({ data: { ...data, applicantId: applicant.id } });
    await auditApplicant(token, "application.update", "ApplicantGuardian", row.id, { relationship: data.relationship });
    return { ok: true, data: { id: row.id } };
  } catch (err) { return fail(err); }
}

export async function uploadApplicationDocument(
  token: string,
  applicationId: string,
  documentCode: string,
  file: { name: string; type: string; size: number; bytes: number[] },
): Promise<ActionResult<{ id: string; blobUrl: string }>> {
  try {
    const applicant = await requireApplicant(token);
    const meta = applicationDocumentUploadSchema.parse({ documentCode, mimeType: file.type, sizeBytes: file.size });
    const app = await prisma.application.findFirstOrThrow({ where: { id: applicationId, applicantId: applicant.id } });
    assertApplicationEditable(app.status);
    const bytes = new Uint8Array(file.bytes);
    const blobUrl = await storeFile(
      `applications/${app.id}/${meta.documentCode}/${Date.now()}-${file.name.replace(/[^\w.\- ]/g, "_")}`,
      bytes, meta.mimeType,
    );
    const row = await prisma.applicationDocument.upsert({
      where: { applicationId_documentCode: { applicationId: app.id, documentCode: meta.documentCode } },
      update: { blobUrl, requirementStatus: "UPLOADED", uploadedAt: new Date(), uploadedById: null, rejectionReason: null },
      create: {
        applicationId: app.id, documentCode: meta.documentCode,
        label: meta.documentCode.replace(/_/g, " "),
        blobUrl, requirementStatus: "UPLOADED", uploadedAt: new Date(), isRequired: true,
      },
    });
    await auditApplicant(token, "application.document.upload", "ApplicationDocument", row.id, { documentCode: meta.documentCode });
    return { ok: true, data: { id: row.id, blobUrl } };
  } catch (err) { return fail(err); }
}

export async function submitApplication(token: string, applicationId: string): Promise<ActionResult<{ applicationNumber: string }>> {
  try {
    const applicant = await requireApplicant(token);
    const app = await prisma.application.findFirstOrThrow({
      where: { id: applicationId, applicantId: applicant.id },
      include: { cycle: true },
    });
    assertApplicationEditable(app.status);
    await ensureChecklistRows(app.id);
    const completeness = await computeApplicationCompleteness(app.id);
    if (completeness.missing.length > 0) {
      return {
        ok: false,
        error: { code: "DOCUMENTS_INCOMPLETE", status: 422, message: `Missing required documents: ${completeness.missing.join(", ")}` },
      };
    }
    // Required applicant fields.
    const missingFields = (["firstName", "lastName", "dateOfBirth", "gender", "region"] as const)
      .filter((f) => !applicant[f]);
    if (missingFields.length) {
      return { ok: false, error: { code: "VALIDATION_ERROR", status: 422, message: `Complete your profile: ${missingFields.join(", ")}` } };
    }
    // Fee gate.
    if (!app.cycle.applicationFeeWaived && app.cycle.applicationFeeAmount) {
      const paid = await prisma.payment.findFirst({
        where: { applicantId: applicant.id, method: "APPLICATION_FEE", voidedAt: null },
      });
      const feeDoc = await prisma.applicationDocument.findUnique({
        where: { applicationId_documentCode: { applicationId: app.id, documentCode: "APPLICATION_FEE_RECEIPT" } },
      });
      if (!paid && feeDoc?.requirementStatus !== "VERIFIED") {
        return { ok: false, error: { code: "APPLICATION_FEE_UNPAID", status: 402, message: "Application fee has not been paid yet." } };
      }
    }
    const snapshot = await snapshotApplication(app.id);
    await prisma.application.update({
      where: { id: app.id },
      data: { status: "SUBMITTED", submittedAt: new Date(), snapshotJson: snapshot as never },
    });
    await auditApplicant(token, "application.submit", "Application", app.id, { applicationNumber: app.applicationNumber });
    await notifyApplicant(applicant.id, "application.submitted", {
      title: "Application submitted",
      body: `Your application ${app.applicationNumber} for ${app.program} has been received.`,
    });
    await notifyAdmissionsQueue("New application submitted", `${app.applicationNumber} — ${app.program}`, `/admissions/applications/${app.id}`);
    return { ok: true, data: { applicationNumber: app.applicationNumber } };
  } catch (err) { return fail(err); }
}

export async function withdrawApplication(token: string, applicationId: string, reasonInput: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const applicant = await requireApplicant(token);
    const { reason } = withdrawSchema.parse(reasonInput);
    const app = await prisma.application.findFirstOrThrow({ where: { id: applicationId, applicantId: applicant.id } });
    const allowed = ["SUBMITTED", "UNDER_REVIEW", "DOCUMENTS_INCOMPLETE", "EXAM_SCHEDULED", "EXAM_COMPLETED", "INTERVIEW_SCHEDULED", "INTERVIEW_COMPLETED", "FOR_DECISION", "WAITLISTED", "OFFER_ISSUED"];
    if (!allowed.includes(app.status)) {
      return { ok: false, error: { code: "WITHDRAW_NOT_ALLOWED", status: 409, message: `Cannot withdraw from status ${app.status}.` } };
    }
    await prisma.application.update({
      where: { id: app.id },
      data: { status: "WITHDRAWN", withdrawnAt: new Date(), withdrawalReason: reason },
    });
    await auditApplicant(token, "application.withdraw", "Application", app.id, { reason });
    await notifyApplicant(applicant.id, "application.withdrawn", {
      title: "Application withdrawn",
      body: "Your application has been withdrawn. You may start a new application in a future cycle.",
    });
    return { ok: true, data: { id: app.id } };
  } catch (err) { return fail(err); }
}

/**
 * Public-safe status — explicit allowlist (spec rule). NEVER include scores,
 * rationale, interviewer names, or other applicants' data here.
 */
export async function getApplicationStatus(token: string): Promise<ActionResult<Record<string, unknown>>> {
  try {
    const applicant = await requireApplicant(token);
    const apps = await prisma.application.findMany({
      where: { applicantId: applicant.id },
      orderBy: { createdAt: "desc" },
      include: { cycle: { select: { code: true, label: true } }, documents: true, offer: { select: { offerNumber: true, expiresAt: true, acceptedAt: true, declinedAt: true } } },
    });
    const NEXT_STEP: Record<string, string> = {
      DRAFT: "Complete your profile and upload the required documents, then submit.",
      SUBMITTED: "Your application is received. Admissions will review your documents.",
      DOCUMENTS_INCOMPLETE: "Please upload the outstanding documents listed below.",
      UNDER_REVIEW: "Your application is under review.",
      EXAM_SCHEDULED: "Prepare for your entrance exam — see the Exam tab for your admit card.",
      EXAM_COMPLETED: "Exam completed. Scores will be released soon.",
      INTERVIEW_SCHEDULED: "Your interview is scheduled — see the Interview tab.",
      INTERVIEW_COMPLETED: "Interview completed. A decision will follow.",
      FOR_DECISION: "Final review in progress.",
      WAITLISTED: "You are on the waitlist. We will notify you if a slot opens.",
      OFFER_ISSUED: "Congratulations! Review and respond to your offer before it expires.",
      OFFER_ACCEPTED: "Offer accepted. Conversion to student follows once enrollment opens.",
      OFFER_DECLINED: "Offer declined.",
      OFFER_EXPIRED: "The offer period has ended. Contact admissions if you wish to reapply.",
      ADMITTED: "Admitted — watch for your offer letter.",
      REJECTED: "We are unable to offer admission this cycle. Thank you for applying.",
      WITHDRAWN: "Application withdrawn.",
      CONVERTED: "Welcome! You are now an enrolled student — log in with your student account.",
    };
    return {
      ok: true,
      data: {
        applications: apps.map((a) => ({
          applicationNumber: a.applicationNumber,
          program: a.program,
          applicantType: a.applicantType,
          status: a.status,
          nextStep: NEXT_STEP[a.status] ?? "",
          cycleLabel: a.cycle.label,
          outstandingDocuments: a.documents
            .filter((d) => d.requirementStatus === "PENDING" || d.requirementStatus === "REJECTED")
            .map((d) => ({ documentCode: d.documentCode, label: d.label, status: d.requirementStatus, rejectionReason: d.rejectionReason })),
          offer: a.offer ? { offerNumber: a.offer.offerNumber, expiresAt: a.offer.expiresAt, accepted: !!a.offer.acceptedAt, declined: !!a.offer.declinedAt } : null,
        })),
      } as Record<string, unknown>,
    };
  } catch (err) { return fail(err); }
}


