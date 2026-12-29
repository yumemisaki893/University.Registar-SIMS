"use server";

import { z } from "zod";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { reviewProgramCreateSchema } from "@/lib/continuing/schemas";
import { type ActionResult } from "@/lib/continuing/shared";
import { storeFile } from "@/lib/admissions/storage";
import { notifyStudent } from "@/lib/notifications/send";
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

const COORD_ROLES = ["ADMIN", "BOARD_REVIEW_COORDINATOR"] as const;

export async function createReviewProgram(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = reviewProgramCreateSchema.parse(input);
    const row = await withAudit(
      { action: "licensure.review.create", entityType: "LicensureReviewProgram", roles: [...COORD_ROLES] },
      async (tx) => {
        await tx.licensureProgram.findUniqueOrThrow({ where: { id: data.licensureProgramId } });
        const created = await tx.licensureReviewProgram.create({
          data: {
            name: data.name, licensureProgramId: data.licensureProgramId, provider: data.provider,
            startDate: data.startDate, endDate: data.endDate,
            scheduleJson: (data.scheduleJson ?? null) as never,
            fee: data.fee ?? null,
            instructorIdsJson: (data.instructorIdsJson ?? null) as never,
            venue: data.venue ?? null, isOnline: data.isOnline,
            capacity: data.capacity ?? null,
            status: "OPEN",
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    revalidateTag("board-performance", "max");
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function enrollInReview(studentId: string, reviewProgramId: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const program = await prisma.licensureReviewProgram.findUniqueOrThrow({ where: { id: reviewProgramId } });
    if (program.status !== "OPEN" && program.status !== "PLANNED") {
      return { ok: false, error: { code: "REVIEW_NOT_OPEN", status: 409, message: `Review program is ${program.status}.` } };
    }
    const isSelf = await prisma.student.findUnique({ where: { id: studentId }, select: { linkedUser: { select: { id: true } } } })
      .then((s) => s?.linkedUser?.id === actor.id).catch(() => false);
    if (!isSelf && !(COORD_ROLES as readonly string[]).includes(actor.role)) {
      throw new ForbiddenError("Review enrollment is self-service or coordinator-only.");
    }
    const row = await withAudit(
      { action: "licensure.review.enroll", entityType: "LicensureReviewEnrollment", roles: [...COORD_ROLES, "STUDENT"] },
      async (tx) => {
        if (program.capacity) {
          const count = await tx.licensureReviewEnrollment.count({ where: { reviewProgramId, status: { notIn: ["CANCELLED", "WITHDRAWN"] } } });
          if (count >= program.capacity) throw coded("CAPACITY_FULL", 409, "Review program capacity is full.");
        }
        const created = await tx.licensureReviewEnrollment.create({
          data: { reviewProgramId, studentId, enrolledById: actor.id },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    await notifyStudent(studentId, {
      type: "licensure.review.enrollment.confirmed",
      title: "Review program enrollment confirmed",
      body: `You are enrolled in ${program.name}.`,
      linkUrl: "/my-ce/licensure",
    }).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordReviewAttendance(enrollmentId: string, input: { attended: boolean; attendanceCount: number }): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ attended: z.boolean(), attendanceCount: z.coerce.number().int().min(0) }).parse(input);
    const row = await withAudit(
      { action: "licensure.review.attendance", entityType: "LicensureReviewEnrollment", roles: [...COORD_ROLES] },
      async (tx) => {
        const updated = await tx.licensureReviewEnrollment.update({
          where: { id: enrollmentId },
          data: { attended: parsed.attended, attendanceCount: parsed.attendanceCount },
          select: { id: true },
        });
        return { entityId: enrollmentId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function completeReviewEnrollment(enrollmentId: string): Promise<ActionResult<{ id: string; certificateBlobUrl: string | null }>> {
  try {
    const enrollment = await prisma.licensureReviewEnrollment.findUniqueOrThrow({
      where: { id: enrollmentId },
      include: {
        reviewProgram: { select: { name: true } },
        student: { select: { firstName: true, lastName: true, studentId: true } },
      },
    });
    let certificateBlobUrl: string | null = null;
    const row = await withAudit(
      { action: "licensure.review.complete", entityType: "LicensureReviewEnrollment", roles: [...COORD_ROLES] },
      async (tx) => {
        const updated = await tx.licensureReviewEnrollment.update({
          where: { id: enrollmentId },
          data: { status: "COMPLETED", completedAt: new Date() },
          select: { id: true },
        });
        const doc = await PDFDocument.create();
        const font = await doc.embedFont(StandardFonts.Helvetica);
        const bold = await doc.embedFont(StandardFonts.HelveticaBold);
        const page = doc.addPage([595, 842]);
        let y = 780;
        const line = (text: string, size = 12, f = font) => { page.drawText(text, { x: 50, y, size, font: f, color: rgb(0.1, 0.1, 0.1) }); y -= size + 8; };
        line(process.env.INSTITUTION_NAME ?? "University Registrar", 16, bold);
        y -= 16;
        line("CERTIFICATE OF LICENSURE REVIEW COMPLETION", 15, bold);
        line(`Awarded to ${enrollment.student.lastName}, ${enrollment.student.firstName} (${enrollment.student.studentId})`);
        line(`Review program: ${enrollment.reviewProgram.name}`);
        line(`Attendance sessions recorded: ${enrollment.attendanceCount}`);
        line(`Issued: ${new Date().toISOString().slice(0, 10)}`);
        const bytes = await doc.save();
        certificateBlobUrl = await storeFile(`licensure/review/${enrollmentId}.pdf`, bytes, "application/pdf");
        return { entityId: enrollmentId, value: { id: updated.id, certificateBlobUrl } };
      },
    );
    await notifyStudent(enrollment.studentId, {
      type: "licensure.review.completed",
      title: "Review program completed",
      body: `You completed ${enrollment.reviewProgram.name}. Your completion certificate is available in your portal.`,
      linkUrl: "/my-ce/licensure",
    }).catch(() => undefined);
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}
