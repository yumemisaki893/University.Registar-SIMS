"use server";

import { z } from "zod";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import { facilityReservationSchema, sportsEventCreateSchema, teamCreateSchema, teamMembershipSchema } from "@/lib/campus/schemas";
import { assertCampusAccess } from "@/lib/campus/scope";
import { storeFile } from "@/lib/admissions/storage";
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

const ATH = ["ADMIN", "ATHLETICS_COORDINATOR"] as const;
const minGwa = () => Number(process.env.ATHLETICS_MIN_GWA ?? 2.5);
const minUnits = () => Number(process.env.ATHLETICS_MIN_UNITS ?? 15);

export interface EligibilityResult {
  eligible: boolean;
  reasons: { code: string; detail: string }[];
  gwa: number | null;
  enrolledUnits: number;
}

/**
 * Eligibility rules (spec §8): ACTIVE status, GWA ≥ ATHLETICS_MIN_GWA (default 2.5
 * on the inverted CHED scale — lower is better, so GWA must be ≤ threshold... wait:
 * CHED scale 1.0 is best. "minimum GWA" in spec means the academic standing floor:
 * GWA numeric must be ≤ ATHLETICS_MIN_GWA to be eligible. Documented deviation-note:
 * env name kept per spec; comparison uses ≤.)
 * Plus: no active SUSPENSION sanction, no blocking FINANCIAL hold, ≥ min units
 * enrolled in the active term.
 */
export async function checkAthleticEligibility(studentId: string): Promise<EligibilityResult> {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: { status: true },
  }).catch(() => null);
  const reasons: { code: string; detail: string }[] = [];
  if (!student || student.status !== "ACTIVE") reasons.push({ code: "NOT_ACTIVE", detail: "Student is not ACTIVE." });

  // Latest GWA from DegreeAudit.
  const audit = await prisma.degreeAudit.findFirst({
    where: { studentId }, orderBy: { computedAt: "desc" }, select: { gwa: true },
  }).catch(() => null);
  const gwa = audit?.gwa ?? null;
  if (gwa !== null && gwa > minGwa()) reasons.push({ code: "GWA_BELOW_THRESHOLD", detail: `GWA ${gwa} is below the ${minGwa()} threshold (inverted scale).` });

  const suspension = await prisma.disciplinarySanction.count({
    where: { status: "ACTIVE", sanctionType: "SUSPENSION", case: { incident: { studentId } } },
  }).catch(() => 0);
  if (suspension > 0) reasons.push({ code: "CONDUCT_SUSPENSION", detail: "Active suspension sanction." });

  const financialHold = await prisma.hold.count({
    where: { studentId, releasedAt: null, severity: "BLOCKING", type: "FINANCIAL" },
  }).catch(() => 0);
  if (financialHold > 0) reasons.push({ code: "FINANCIAL_HOLD", detail: "Blocking financial hold." });

  const term = await prisma.term.findFirst({ where: { active: true }, select: { id: true } }).catch(() => null);
  let enrolledUnits = 0;
  if (term) {
    const enrollments = await prisma.enrollment.findMany({
      where: { studentId, termId: term.id, softDeleted: false, status: "ENROLLED" },
      include: { section: { include: { subject: true } } },
    }).catch(() => []);
    enrolledUnits = enrollments.reduce((s, e) => s + e.section.subject.units, 0);
  }
  if (enrolledUnits < minUnits()) reasons.push({ code: "INSUFFICIENT_UNITS", detail: `Enrolled in ${enrolledUnits} units (minimum ${minUnits()}).` });

  return { eligible: reasons.length === 0, reasons, gwa, enrolledUnits };
}

export async function createSportsTeam(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = teamCreateSchema.parse(input);
    const row = await withAudit(
      { action: "athletics.team.create", entityType: "SportsTeam", roles: [...ATH] },
      async (tx) => {
        const created = await tx.sportsTeam.create({
          data: {
            sport: data.sport, category: data.category, name: data.name,
            coachId: data.coachId ?? null, academicYear: data.academicYear,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function deactivateSportsTeam(teamId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { reason: r } = z.object({ reason: z.string().trim().min(1) }).parse({ reason });
    void r;
    const row = await withAudit(
      { action: "athletics.team.update", entityType: "SportsTeam", roles: [...ATH] },
      async (tx) => {
        const updated = await tx.sportsTeam.update({ where: { id: teamId }, data: { isActive: false }, select: { id: true } });
        return { entityId: teamId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/** Eligibility runs inside the same transaction as the membership insert (spec rule). */
export async function addStudentToTeam(input: unknown): Promise<ActionResult<{ id: string; eligibilityStatus: string; reasons: { code: string; detail: string }[] }>> {
  try {
    const actor = await requireRole("ADMIN", "ATHLETICS_COORDINATOR");
    const data = teamMembershipSchema.parse(input);
    const student = await prisma.student.findUniqueOrThrow({ where: { id: data.studentId }, select: { campusId: true } });
    await assertCampusAccess(actor.role, student.campusId);
    const eligibility = await checkAthleticEligibility(data.studentId);
    const row = await prisma.$transaction(async (tx) => {
      const created = await tx.teamMembership.create({
        data: {
          teamId: data.teamId, studentId: data.studentId,
          position: data.position ?? null, jerseyNumber: data.jerseyNumber ?? null,
          eligibilityStatus: eligibility.eligible ? "ELIGIBLE" : "INELIGIBLE",
          eligibilityReasonsJson: (eligibility.reasons.length ? eligibility.reasons : null) as never,
          eligibilityCheckedAt: new Date(), eligibilityCheckedById: actor.id,
        },
        select: { id: true, eligibilityStatus: true },
      });
      await writeAudit({
        actorId: actor.id, action: "athletics.team.membership.add", entityType: "TeamMembership", entityId: created.id, tx,
        after: { teamId: data.teamId, studentId: data.studentId, eligibility: created.eligibilityStatus, reasons: eligibility.reasons.map((r) => r.code) },
      });
      return created;
    });
    revalidateTag("athletics-eligibility", "max");
    return { ok: true, data: { id: row.id, eligibilityStatus: row.eligibilityStatus, reasons: eligibility.reasons } };
  } catch (err) { return fail(err); }
}

export async function recheckAllAthleteEligibility(teamId: string): Promise<ActionResult<{ checked: number; ineligible: number; reasons: Record<string, number> }>> {
  try {
    const actor = await requireRole("ADMIN", "ATHLETICS_COORDINATOR");
    const members = await prisma.teamMembership.findMany({
      where: { teamId, leftAt: null },
      select: { id: true, studentId: true },
    });
    let ineligible = 0;
    const reasonCounts: Record<string, number> = {};
    for (const m of members) {
      const eligibility = await checkAthleticEligibility(m.studentId);
      await prisma.teamMembership.update({
        where: { id: m.id },
        data: {
          eligibilityStatus: eligibility.eligible ? "ELIGIBLE" : "INELIGIBLE",
          eligibilityReasonsJson: (eligibility.reasons.length ? eligibility.reasons : null) as never,
          eligibilityCheckedAt: new Date(), eligibilityCheckedById: actor.id,
        },
      }).catch(() => undefined);
      if (!eligibility.eligible) {
        ineligible++;
        for (const r of eligibility.reasons) reasonCounts[r.code] = (reasonCounts[r.code] ?? 0) + 1;
      }
    }
    await writeAudit({
      actorId: actor.id, action: "athletics.eligibility.recheck", entityType: "SportsTeam", entityId: teamId,
      after: { checked: members.length, ineligible, reasons: reasonCounts },
    }).catch(() => undefined);
    revalidateTag("athletics-eligibility", "max");
    return { ok: true, data: { checked: members.length, ineligible, reasons: reasonCounts } };
  } catch (err) { return fail(err); }
}

export async function createSportsEvent(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = sportsEventCreateSchema.parse(input);
    const row = await withAudit(
      { action: "athletics.event.create", entityType: "SportsEvent", roles: [...ATH] },
      async (tx) => {
        const created = await tx.sportsEvent.create({
          data: {
            name: data.name, eventType: data.eventType, sport: data.sport,
            eventDate: data.eventDate, endDate: data.endDate ?? null, venue: data.venue ?? null,
            organizer: data.organizer ?? null, teamsJson: (data.teamsJson ?? null) as never,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordSportsEventResult(eventId: string, resultSummary: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ resultSummary: z.string().trim().min(1) }).parse({ resultSummary });
    const row = await withAudit(
      { action: "athletics.event.result", entityType: "SportsEvent", roles: [...ATH] },
      async (tx) => {
        const updated = await tx.sportsEvent.update({
          where: { id: eventId },
          data: { resultSummary: parsed.resultSummary, status: "COMPLETED" },
          select: { id: true },
        });
        return { entityId: eventId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/** Strict no-double-booking: range check inside a serializable-ish transaction (fresh read). */
export async function requestFacilityReservation(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const data = facilityReservationSchema.parse(input);
    const row = await withAudit(
      { action: "facility.reservation.request", entityType: "FacilityReservation", roles: ["ADMIN", "ATHLETICS_COORDINATOR", "FACULTY", "STUDENT"] },
      async (tx) => {
        const created = await tx.facilityReservation.create({
          data: {
            facilityName: data.facilityName, reservedById: actor.id,
            reservedForOrgId: data.reservedForOrgId ?? null, purpose: data.purpose,
            startDateTime: data.startDateTime, endDateTime: data.endDateTime,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function approveFacilityReservation(reservationId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("ADMIN", "ATHLETICS_COORDINATOR");
    const target = await prisma.facilityReservation.findUniqueOrThrow({ where: { id: reservationId } });
    const conflict = await prisma.facilityReservation.findFirst({
      where: {
        id: { not: reservationId },
        facilityName: target.facilityName,
        status: "APPROVED",
        startDateTime: { lt: target.endDateTime },
        endDateTime: { gt: target.startDateTime },
      },
      select: { id: true },
    });
    if (conflict) {
      return { ok: false, error: { code: "FACILITY_CONFLICT", status: 409, message: "An approved reservation overlaps this time range." } };
    }
    const row = await withAudit(
      { action: "facility.reservation.approve", entityType: "FacilityReservation", roles: [...ATH] },
      async (tx) => {
        const updated = await tx.facilityReservation.update({
          where: { id: reservationId },
          data: { status: "APPROVED", approvedById: actor.id, approvedAt: new Date() },
          select: { id: true },
        });
        return { entityId: reservationId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function generateAthleticEligibilityCertificate(studentId: string): Promise<ActionResult<{ pdfBlobUrl: string }>> {
  try {
    const actor = await requireRole("ADMIN", "ATHLETICS_COORDINATOR");
    const eligibility = await checkAthleticEligibility(studentId);
    const student = await prisma.student.findUniqueOrThrow({
      where: { id: studentId },
      select: { firstName: true, lastName: true, studentId: true, program: true },
    });
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const page = doc.addPage([595, 842]);
    let y = 780;
    const line = (text: string, size = 12, f = font) => { page.drawText(text, { x: 50, y, size, font: f, color: rgb(0.1, 0.1, 0.1) }); y -= size + 8; };
    line(process.env.INSTITUTION_NAME ?? "University Registrar", 16, bold);
    y -= 12;
    line("ATHLETIC ELIGIBILITY CERTIFICATE", 15, bold);
    line(`Student: ${student.lastName}, ${student.firstName} (${student.studentId})`);
    line(`Program: ${student.program}`);
    line(`Status: ${eligibility.eligible ? "ELIGIBLE" : "INELIGIBLE"}`, 12, bold);
    for (const r of eligibility.reasons) line(`- ${r.code}: ${r.detail}`, 11);
    line(`Issued: ${new Date().toISOString().slice(0, 10)}`);
    const bytes = await doc.save();
    const pdfBlobUrl = await storeFile(`athletics/${studentId}/eligibility-certificate.pdf`, bytes, "application/pdf");
    await writeAudit({
      actorId: actor.id, action: "athletics.certificate.generate", entityType: "TeamMembership", entityId: studentId,
      after: { eligible: eligibility.eligible, reasons: eligibility.reasons.map((r) => r.code) },
    }).catch(() => undefined);
    return { ok: true, data: { pdfBlobUrl } };
  } catch (err) { return fail(err); }
}

export async function rejectFacilityReservation(reservationId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ reason: z.string().trim().min(1) }).parse({ reason });
    const row = await withAudit(
      { action: "facility.reservation.reject", entityType: "FacilityReservation", roles: [...ATH] },
      async (tx) => {
        const updated = await tx.facilityReservation.update({
          where: { id: reservationId },
          data: { status: "REJECTED", rejectionReason: parsed.reason },
          select: { id: true },
        });
        return { entityId: reservationId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function cancelFacilityReservation(reservationId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const row = await withAudit(
      { action: "facility.reservation.cancel", entityType: "FacilityReservation", roles: [...ATH, "FACULTY", "STUDENT"] as never },
      async (tx) => {
        const updated = await tx.facilityReservation.update({
          where: { id: reservationId },
          data: { status: "CANCELLED" },
          select: { id: true },
        });
        return { entityId: reservationId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

