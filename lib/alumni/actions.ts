"use server";

import { z } from "zod";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { alumniEventCreateSchema, chapterCreateSchema, donationSchema, givingCampaignSchema, mentorshipRequestSchema } from "@/lib/phase13/schemas";
import { dec } from "@/lib/finance/money";
import { storeFile } from "@/lib/admissions/storage";
import { notify } from "@/lib/notifications/send";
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

const OFFICER = ["ADMIN", "ALUMNI_RELATIONS_OFFICER"] as const;

async function touchEngagement(alumniId: string): Promise<void> {
  await prisma.alumniRecord.update({
    where: { id: alumniId },
    data: { lastEngagementAt: new Date() },
  }).catch(() => undefined);
  await recomputeEngagementScore(alumniId).catch(() => undefined);
}

/** Pure scoring: donations, attendance, mentorship, chapters, profile completeness → 0..100. */
function computeEngagementScoreFromParts(parts: {
  donationTotal: number; eventsAttended: number; mentorships: number; chapters: number; profileComplete: boolean;
}): number {
  let score = 0;
  score += Math.min(40, parts.donationTotal / 1000); // ₱40k+ caps at 40
  score += Math.min(25, parts.eventsAttended * 5);
  score += Math.min(20, parts.mentorships * 10);
  score += Math.min(10, parts.chapters * 5);
  score += parts.profileComplete ? 5 : 0;
  return Math.min(100, Math.round(score));
}

export async function recomputeEngagementScore(alumniId: string): Promise<number> {
  const [alumni, donations, attended, mentorships] = await Promise.all([
    prisma.alumniRecord.findUniqueOrThrow({ where: { id: alumniId } }),
    prisma.donation.aggregate({ where: { alumniId }, _sum: { amount: true } }).catch(() => null),
    prisma.alumniEventRegistration.count({ where: { alumniId, attended: true } }).catch(() => 0),
    prisma.alumniMentorship.count({ where: { mentorAlumniId: alumniId, status: { in: ["ACCEPTED", "ACTIVE", "COMPLETED"] } } }).catch(() => 0),
  ]);
  const profileComplete = !!(alumni.currentEmail && alumni.currentPhone && alumni.currentCountry) || !!(alumni.currentEmail && alumni.linkedinUrl);
  const chapters = await prisma.alumniChapter.count({ where: { coordinatorAlumniId: alumniId } }).catch(() => 0);
  const score = computeEngagementScoreFromParts({
    donationTotal: Number(donations?._sum.amount ?? 0),
    eventsAttended: attended, mentorships, chapters,
    profileComplete,
  });
  await prisma.alumniRecord.update({ where: { id: alumniId }, data: { engagementScore: score } });
  return score;
}

export async function recomputeAllEngagementScores(actorId: string | null): Promise<{ updated: number }> {
  const all = await prisma.alumniRecord.findMany({ select: { id: true }, take: 5000 }).catch(() => []);
  let updated = 0;
  for (const a of all) {
    await recomputeEngagementScore(a.id).then(() => updated++).catch(() => undefined);
  }
  await writeAudit({
    actorId, action: "alumni.engagement.recompute", entityType: "AlumniRecord", entityId: null,
    after: { updated, actorKind: actorId ? "STAFF" : "SYSTEM" },
  }).catch(() => undefined);
  revalidateTag("alumni-engagement", "max");
  return { updated };
}

export async function enrichAlumniProfile(alumniId: string, input: unknown): Promise<ActionResult<{ id: string; alumniNumber: string | null }>> {
  try {
    const actor = await requireUser();
    const data = z.object({
      currentCountry: z.string().optional(), linkedinUrl: z.string().url().optional(),
      currentEmail: z.email().optional(), currentPhone: z.string().optional(),
      currentAddress: z.string().optional(), employer: z.string().optional(),
      jobTitle: z.string().optional(), consentToContact: z.boolean().optional(),
    }).parse(input);
    const alumni = await prisma.alumniRecord.findUniqueOrThrow({ where: { id: alumniId }, include: { student: { select: { linkedUser: { select: { id: true } } } } } });
    const isSelf = alumni.student.linkedUser?.id === actor.id;
    if (!isSelf && !["ADMIN", "ALUMNI_RELATIONS_OFFICER"].includes(actor.role)) {
      throw new ForbiddenError("Only the alumnus or alumni relations may enrich this profile.");
    }
    let alumniNumber = alumni.alumniNumber;
    const result = await prisma.$transaction(async (tx) => {
      if (!alumniNumber) {
        const year = new Date().getFullYear();
        const count = await tx.alumniRecord.count({ where: { alumniNumber: { not: null } } });
        alumniNumber = `ALUM-${year}-${String(count + 1).padStart(4, "0")}`;
        await writeAudit({
          actorId: actor.id, action: "alumni.number.assign", entityType: "AlumniRecord", entityId: alumniId, tx,
          after: { alumniNumber },
        }).catch(() => undefined);
      }
      const updated = await tx.alumniRecord.update({
        where: { id: alumniId },
        data: { ...data, alumniNumber },
        select: { id: true },
      });
      await writeAudit({
        actorId: actor.id, action: "alumni.profile.update", entityType: "AlumniRecord", entityId: alumniId, tx,
        after: { fields: Object.keys(data) },
      });
      return updated;
    });
    await touchEngagement(alumniId);
    return { ok: true, data: { id: result.id, alumniNumber } };
  } catch (err) { return fail(err); }
}

export async function createAlumniEvent(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = alumniEventCreateSchema.parse(input);
    const row = await withAudit(
      { action: "alumni.event.create", entityType: "AlumniEvent", roles: [...OFFICER] },
      async (tx, actor) => {
        const created = await tx.alumniEvent.create({
          data: {
            title: data.title, description: data.description ?? null, eventType: data.eventType,
            eventDate: data.eventDate, endDate: data.endDate ?? null, venue: data.venue ?? null,
            isOnline: data.isOnline, meetingUrl: data.meetingUrl ?? null,
            capacity: data.capacity ?? null,
            fee: data.fee !== undefined ? (dec(data.fee) as never) : null,
            organizerId: actor.id,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function registerForAlumniEvent(eventId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const alumni = await prisma.alumniRecord.findFirst({
      where: { student: { linkedUser: { id: actor.id } } },
      select: { id: true },
    }).catch(() => null);
    if (!alumni) throw coded("NO_ALUMNI_RECORD", 422, "No alumni record linked to your account.");
    const event = await prisma.alumniEvent.findUniqueOrThrow({ where: { id: eventId } });
    if (event.capacity !== null && event.registeredCount >= event.capacity) {
      throw coded("CAPACITY_FULL", 409, "Event capacity reached.");
    }
    const row = await withAudit(
      { action: "alumni.event.register", entityType: "AlumniEventRegistration", roles: ["ADMIN", "ALUMNI_RELATIONS_OFFICER"] },
      async (tx) => {
        const created = await tx.alumniEventRegistration.create({
          data: { eventId, alumniId: alumni.id },
          select: { id: true },
        });
        await tx.alumniEvent.update({ where: { id: eventId }, data: { registeredCount: { increment: 1 } } });
        return { entityId: created.id, value: created };
      },
    );
    await touchEngagement(alumni.id);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordAlumniEventAttendance(eventId: string, alumniIds: string[]): Promise<ActionResult<{ marked: number }>> {
  try {
    const actor = await requireRole("ADMIN", "ALUMNI_RELATIONS_OFFICER");
    const ids = z.array(z.string()).parse(alumniIds);
    const result = await prisma.alumniEventRegistration.updateMany({
      where: { eventId, alumniId: { in: ids } },
      data: { attended: true, attendedAt: new Date() },
    });
    await writeAudit({
      actorId: actor.id, action: "alumni.event.attendance", entityType: "AlumniEvent", entityId: eventId,
      after: { marked: result.count },
    }).catch(() => undefined);
    for (const id of ids) await touchEngagement(id).catch(() => undefined);
    return { ok: true, data: { marked: result.count } };
  } catch (err) { return fail(err); }
}

export async function createGivingCampaign(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = givingCampaignSchema.parse(input);
    const row = await withAudit(
      { action: "alumni.campaign.create", entityType: "GivingCampaign", roles: [...OFFICER] },
      async (tx, actor) => {
        const created = await tx.givingCampaign.create({
          data: { ...data, goalAmount: dec(data.goalAmount) as never, createdById: actor.id },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

async function nextTaxReceiptNumber(tx: import("@/generated/prisma/client").Prisma.TransactionClient): Promise<string> {
  const year = new Date().getFullYear();
  const count = await tx.donation.count({ where: { taxReceiptNumber: { not: null } } });
  return `OR-${year}-${String(count + 1).padStart(6, "0")}`;
}

export async function recordDonation(input: unknown): Promise<ActionResult<{ id: string; taxReceiptNumber: string; receiptBlobUrl: string | null }>> {
  try {
    const actor = await requireRole("ADMIN", "ALUMNI_RELATIONS_OFFICER");
    const data = donationSchema.parse(input);
    const result = await prisma.$transaction(async (tx) => {
      const taxReceiptNumber = await nextTaxReceiptNumber(tx);
      const created = await tx.donation.create({
        data: {
          campaignId: data.campaignId ?? null, alumniId: data.alumniId ?? null,
          donorName: data.donorName, donorEmail: data.donorEmail ?? null,
          donorPhone: data.donorPhone ?? null, donorAddress: data.donorAddress ?? null,
          isAnonymous: data.isAnonymous, amount: dec(data.amount) as never,
          currency: data.currency, paymentMethod: data.paymentMethod,
          paymentReference: data.paymentReference ?? null,
          purpose: data.purpose ?? null, notes: data.notes ?? null,
          taxReceiptNumber, recordedById: actor.id,
        },
        select: { id: true },
      });
      if (data.campaignId) {
        await tx.givingCampaign.update({
          where: { id: data.campaignId },
          data: { raisedAmount: { increment: dec(data.amount) as never } },
        }).catch(() => undefined);
      }
      await writeAudit({
        actorId: actor.id, action: "alumni.donation.record", entityType: "Donation", entityId: created.id, tx,
        after: { amount: data.amount, donorName: data.donorName, taxReceiptNumber },
      });
      return { id: created.id, taxReceiptNumber };
    });
    // Receipt PDF (pdf-lib).
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const page = doc.addPage([595, 842]);
    let y = 780;
    const line = (text: string, size = 12, f = font) => { page.drawText(text, { x: 50, y, size, font: f, color: rgb(0.1, 0.1, 0.1) }); y -= size + 8; };
    line(process.env.INSTITUTION_NAME ?? "University Registrar", 16, bold);
    y -= 12;
    line("OFFICIAL RECEIPT — DONATION", 15, bold);
    line(`Receipt No.: ${result.taxReceiptNumber}`);
    line(`Date: ${new Date().toISOString().slice(0, 10)}`);
    line(`Received from: ${data.isAnonymous ? "Anonymous donor" : data.donorName}`);
    line(`Amount: ${data.currency} ${Number(data.amount).toFixed(2)} via ${data.paymentMethod}`);
    if (data.purpose) line(`Purpose: ${data.purpose}`);
    line("Thank you for your generosity.");
    const bytes = await doc.save();
    const receiptBlobUrl = await storeFile(`donations/${result.taxReceiptNumber}.pdf`, bytes, "application/pdf").catch(() => null);
    if (receiptBlobUrl) {
      await prisma.donation.update({ where: { id: result.id }, data: { receiptBlobUrl } }).catch(() => undefined);
    }
    if (data.alumniId) await touchEngagement(data.alumniId).catch(() => undefined);
    revalidateTag("alumni-engagement", "max");
    return { ok: true, data: { id: result.id, taxReceiptNumber: result.taxReceiptNumber, receiptBlobUrl } };
  } catch (err) { return fail(err); }
}

export async function sendAcknowledgment(donationId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("ADMIN", "ALUMNI_RELATIONS_OFFICER");
    const donation = await prisma.donation.findUniqueOrThrow({ where: { id: donationId }, select: { donorEmail: true, alumniId: true, amount: true, taxReceiptNumber: true } });
    if (donation.alumniId) {
      const alumni = await prisma.alumniRecord.findUnique({ where: { id: donation.alumniId }, include: { student: { select: { linkedUser: { select: { id: true } } } } } }).catch(() => null);
      if (alumni?.student.linkedUser?.id) {
        await notify({
          recipientId: alumni.student.linkedUser.id, type: "alumni.donation.thanks",
          title: "Thank you for your donation",
          body: `Receipt ${donation.taxReceiptNumber} for ₱${Number(donation.amount).toFixed(2)} — thank you for giving back.`,
          email: true,
        }).catch(() => undefined);
      }
    }
    await prisma.donation.update({ where: { id: donationId }, data: { acknowledgmentSentAt: new Date() } });
    void actor;
    return { ok: true, data: { id: donationId } };
  } catch (err) { return fail(err); }
}

export async function getDonationSummary(alumniId: string) {
  const donations = await prisma.donation.findMany({
    where: { alumniId }, orderBy: { paymentDate: "desc" },
  }).catch(() => []);
  const total = donations.reduce((s, d) => s + Number(d.amount.toFixed(2)), 0);
  return { donations: JSON.parse(JSON.stringify(donations)), totalGiving: total, count: donations.length };
}

export async function requestMentorship(menteeStudentId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const data = mentorshipRequestSchema.parse(input);
    const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } }).catch(() => null);
    if (me?.linkedStudentId !== menteeStudentId && !["ADMIN", "ALUMNI_RELATIONS_OFFICER"].includes(actor.role)) {
      throw coded("FORBIDDEN", 403, "Students request mentorship for themselves.");
    }
    const row = await withAudit(
      { action: "alumni.mentorship.request", entityType: "AlumniMentorship", roles: ["ADMIN", "ALUMNI_RELATIONS_OFFICER", "STUDENT"] },
      async (tx) => {
        const created = await tx.alumniMentorship.create({
          data: { mentorAlumniId: data.mentorAlumniId, menteeStudentId, focusArea: data.focusArea },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    const mentor = await prisma.alumniRecord.findUnique({ where: { id: data.mentorAlumniId }, include: { student: { select: { linkedUser: { select: { id: true } } } } } }).catch(() => null);
    if (mentor?.student.linkedUser?.id) {
      await notify({
        recipientId: mentor.student.linkedUser.id, type: "alumni.mentorship.request",
        title: "Mentorship request", body: `A student requested mentorship (${data.focusArea}).`,
        email: true,
      }).catch(() => undefined);
    }
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function respondToMentorship(mentorshipId: string, status: "ACCEPTED" | "DECLINED"): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const parsed = z.object({ status: z.enum(["ACCEPTED", "DECLINED"]) }).parse({ status });
    const mentorship = await prisma.alumniMentorship.findUniqueOrThrow({ where: { id: mentorshipId }, include: { mentor: { include: { student: { select: { linkedUser: { select: { id: true } } } } } } } });
    const isMentor = mentorship.mentor.student.linkedUser?.id === actor.id;
    if (!isMentor && !["ADMIN", "ALUMNI_RELATIONS_OFFICER"].includes(actor.role)) {
      throw coded("FORBIDDEN", 403, "Only the mentor may respond.");
    }
    const row = await withAudit(
      { action: "alumni.mentorship.respond", entityType: "AlumniMentorship", roles: ["ADMIN", "ALUMNI_RELATIONS_OFFICER"] },
      async (tx) => {
        const updated = await tx.alumniMentorship.update({
          where: { id: mentorshipId },
          data: {
            status: parsed.status,
            startedAt: parsed.status === "ACCEPTED" ? new Date() : null,
          },
          select: { id: true },
        });
        return { entityId: mentorshipId, value: updated };
      },
    );
    await touchEngagement(mentorship.mentorAlumniId).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function logMentorshipMeeting(mentorshipId: string, notes: string): Promise<ActionResult<{ id: string; meetingCount: number }>> {
  try {
    const actor = await requireUser();
    void actor;
    const parsed = z.object({ notes: z.string().trim().min(1) }).parse({ notes });
    const row = await withAudit(
      { action: "alumni.mentorship.meeting", entityType: "AlumniMentorship", roles: ["ADMIN", "ALUMNI_RELATIONS_OFFICER", "STUDENT"] },
      async (tx) => {
        const updated = await tx.alumniMentorship.update({
          where: { id: mentorshipId },
          data: { meetingCount: { increment: 1 }, notes: parsed.notes, status: "ACTIVE" },
          select: { id: true, meetingCount: true },
        });
        return { entityId: mentorshipId, value: updated };
      },
    );
    return { ok: true, data: { id: row.id, meetingCount: row.meetingCount } };
  } catch (err) { return fail(err); }
}

export async function completeMentorship(mentorshipId: string, feedback: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ feedback: z.string().trim().min(1) }).parse({ feedback });
    const mentorship = await prisma.alumniMentorship.findUniqueOrThrow({ where: { id: mentorshipId }, select: { mentorAlumniId: true } });
    const row = await withAudit(
      { action: "alumni.mentorship.meeting", entityType: "AlumniMentorship", roles: ["ADMIN", "ALUMNI_RELATIONS_OFFICER", "STUDENT"] },
      async (tx) => {
        const updated = await tx.alumniMentorship.update({
          where: { id: mentorshipId },
          data: { status: "COMPLETED", endedAt: new Date(), mentorFeedback: parsed.feedback },
          select: { id: true },
        });
        return { entityId: mentorshipId, value: updated };
      },
    );
    await touchEngagement(mentorship.mentorAlumniId).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function createAlumniChapter(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = chapterCreateSchema.parse(input);
    const row = await withAudit(
      { action: "alumni.chapter.create", entityType: "AlumniChapter", roles: [...OFFICER] },
      async (tx) => {
        const created = await tx.alumniChapter.create({
          data: { ...data, coordinatorAlumniId: data.coordinatorAlumniId ?? null },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function assignChapterCoordinator(chapterId: string, alumniId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "alumni.chapter.coordinator.assign", entityType: "AlumniChapter", roles: [...OFFICER] },
      async (tx) => {
        const updated = await tx.alumniChapter.update({
          where: { id: chapterId },
          data: { coordinatorAlumniId: alumniId },
          select: { id: true },
        });
        return { entityId: chapterId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function joinChapter(chapterId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const alumni = await prisma.alumniRecord.findFirst({
      where: { student: { linkedUser: { id: actor.id } } },
      select: { id: true },
    }).catch(() => null);
    if (!alumni) throw coded("NO_ALUMNI_RECORD", 422, "No alumni record linked.");
    const row = await withAudit(
      { action: "alumni.chapter.join", entityType: "AlumniChapter", roles: ["ADMIN", "ALUMNI_RELATIONS_OFFICER"] },
      async (tx) => {
        const updated = await tx.alumniChapter.update({
          where: { id: chapterId },
          data: { memberCount: { increment: 1 } },
          select: { id: true },
        });
        return { entityId: chapterId, value: updated };
      },
    );
    await touchEngagement(alumni.id).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/** Phase 7 compatibility export (AlumniForm posts by studentId). */
export async function updateAlumniRecord(studentId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const data = z.object({
      currentEmail: z.email().optional(), currentPhone: z.string().optional(),
      currentAddress: z.string().optional(), employer: z.string().optional(),
      jobTitle: z.string().optional(), consentToContact: z.boolean().optional(),
    }).parse(input);
    const alumni = await prisma.alumniRecord.findUniqueOrThrow({ where: { studentId } });
    const me = await prisma.user.findUnique({ where: { id: actor.id }, select: { linkedStudentId: true } }).catch(() => null);
    const isSelf = me?.linkedStudentId === studentId;
    if (!isSelf && !["ADMIN", "ALUMNI_RELATIONS_OFFICER"].includes(actor.role)) {
      throw new ForbiddenError("Only the alumnus or alumni relations may update this record.");
    }
    const row = await withAudit(
      { action: "alumni.profile.update", entityType: "AlumniRecord", roles: ["ADMIN", "ALUMNI_RELATIONS_OFFICER", "STUDENT"] },
      async (tx) => {
        const updated = await tx.alumniRecord.update({ where: { id: alumni.id }, data, select: { id: true } });
        return { entityId: alumni.id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}
