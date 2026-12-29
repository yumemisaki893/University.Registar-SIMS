"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole, requireUser } from "@/lib/auth/guards";
import { ForbiddenError, toActionError } from "@/lib/auth/errors";
import { withAudit } from "@/lib/audit/wrap";
import { writeAudit } from "@/lib/audit/log";
import {
  borrowingCreateSchema, fineAssessmentSchema, fineWaiverSchema,
  libraryCopyCreateSchema, libraryItemCreateSchema, libraryFineBlockThreshold, reservationSchema,
} from "@/lib/campus/schemas";
import { dec } from "@/lib/finance/money";
import { notifyStudent, notify } from "@/lib/notifications/send";
import { assertCampusAccess } from "@/lib/campus/scope";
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

const LIB = ["ADMIN", "LIBRARIAN"] as const;

// ── Catalog ─────────────────────────────────────────────────────────────────

export async function createLibraryItem(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = libraryItemCreateSchema.parse(input);
    const row = await withAudit(
      { action: "library.item.create", entityType: "LibraryItem", roles: [...LIB] },
      async (tx) => {
        const created = await tx.libraryItem.create({
          data: {
            accessionNumber: data.accessionNumber, title: data.title, subtitle: data.subtitle ?? null,
            author: data.author ?? null, publisher: data.publisher ?? null,
            publicationYear: data.publicationYear ?? null, edition: data.edition ?? null,
            isbn: data.isbn ?? null, category: data.category, subCategory: data.subCategory ?? null,
            language: data.language, pages: data.pages ?? null, description: data.description ?? null,
            coverImageUrl: data.coverImageUrl ?? null, format: data.format,
            digitalResourceUrl: data.digitalResourceUrl ?? null,
            replacementCost: data.replacementCost !== undefined ? (dec(data.replacementCost) as never) : null,
            tagsJson: data.tagsJson as never, isReferenceOnly: data.isReferenceOnly,
            createdById: (await requireUser()).id,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateLibraryItem(id: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = libraryItemCreateSchema.partial().parse(input);
    const row = await withAudit(
      { action: "library.item.update", entityType: "LibraryItem", roles: [...LIB] },
      async (tx) => {
        const updated = await tx.libraryItem.update({
          where: { id },
          data: {
            ...(data.title !== undefined ? { title: data.title } : {}),
            ...(data.author !== undefined ? { author: data.author ?? null } : {}),
            ...(data.isbn !== undefined ? { isbn: data.isbn ?? null } : {}),
            ...(data.description !== undefined ? { description: data.description ?? null } : {}),
            ...(data.isReferenceOnly !== undefined ? { isReferenceOnly: data.isReferenceOnly } : {}),
            ...(data.replacementCost !== undefined ? { replacementCost: dec(data.replacementCost) as never } : {}),
            ...(data.tagsJson !== undefined ? { tagsJson: data.tagsJson as never } : {}),
          },
          select: { id: true },
        });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function archiveLibraryItem(id: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { reason: r } = z.object({ reason: z.string().trim().min(1) }).parse({ reason });
    void r;
    const row = await withAudit(
      { action: "library.item.archive", entityType: "LibraryItem", roles: [...LIB] },
      async (tx) => {
        const updated = await tx.libraryItem.update({ where: { id }, data: { isActive: false }, select: { id: true } });
        return { entityId: id, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function addLibraryCopy(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = libraryCopyCreateSchema.parse(input);
    const row = await withAudit(
      { action: "library.copy.create", entityType: "LibraryCopy", roles: [...LIB] },
      async (tx) => {
        const created = await tx.libraryCopy.create({
          data: {
            itemId: data.itemId, copyNumber: data.copyNumber, barcodeValue: data.barcodeValue,
            acquisitionDate: data.acquisitionDate ?? new Date(),
            acquisitionSource: data.acquisitionSource ?? null,
            condition: data.condition, location: data.location ?? null,
            isReferenceOnly: data.isReferenceOnly,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function updateLibraryCopyCondition(copyId: string, condition: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.enum(["NEW", "GOOD", "FAIR", "POOR", "DAMAGED", "LOST"]).parse(condition);
    const row = await withAudit(
      { action: "library.copy.update", entityType: "LibraryCopy", roles: [...LIB] },
      async (tx) => {
        const updated = await tx.libraryCopy.update({ where: { id: copyId }, data: { condition: parsed }, select: { id: true } });
        return { entityId: copyId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function markCopyLost(copyId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { reason: r } = z.object({ reason: z.string().trim().min(1) }).parse({ reason });
    void r;
    const row = await withAudit(
      { action: "library.copy.lost", entityType: "LibraryCopy", roles: [...LIB] },
      async (tx) => {
        const updated = await tx.libraryCopy.update({
          where: { id: copyId },
          data: { status: "LOST", condition: "LOST" },
          select: { id: true },
        });
        return { entityId: copyId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function withdrawCopy(copyId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { reason: r } = z.object({ reason: z.string().trim().min(1) }).parse({ reason });
    void r;
    const row = await withAudit(
      { action: "library.copy.withdraw", entityType: "LibraryCopy", roles: [...LIB] },
      async (tx) => {
        const updated = await tx.libraryCopy.update({ where: { id: copyId }, data: { status: "WITHDRAWN" }, select: { id: true } });
        return { entityId: copyId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

// ── Patron status (used by Phase 7 clearance) ───────────────────────────────

export async function getStudentLibraryStatus(studentId: string) {
  const [activeBorrowings, overdue, fines, reservations, holds] = await Promise.all([
    prisma.libraryBorrowing.count({ where: { studentId, status: { in: ["ACTIVE", "OVERDUE"] } } }),
    prisma.libraryBorrowing.count({ where: { studentId, status: "OVERDUE" } }),
    prisma.libraryFine.findMany({
      where: { status: "UNPAID", borrowing: { studentId } },
      select: { amount: true },
    }),
    prisma.libraryReservation.count({ where: { studentId, status: "ACTIVE" } }),
    prisma.hold.findMany({
      where: { studentId, releasedAt: null, severity: "BLOCKING", type: "LIBRARY" },
      select: { id: true },
    }),
  ]);
  const unpaidFinesTotal = fines.reduce((s, f) => s + Number(f.amount.toFixed(2)), 0);
  const isBlocked = unpaidFinesTotal > libraryFineBlockThreshold() || overdue > 0 || holds.length > 0;
  return { activeBorrowings, overdueCount: overdue, unpaidFinesTotal, activeReservations: reservations, isBlocked };
}

// ── Circulation ─────────────────────────────────────────────────────────────

export async function checkoutCopy(input: unknown): Promise<ActionResult<{ borrowingId: string; dueAt: string }>> {
  try {
    const actor = await requireRole("ADMIN", "LIBRARIAN");
    const data = borrowingCreateSchema.parse(input);
    if (data.studentId) {
      const student = await prisma.student.findUniqueOrThrow({ where: { id: data.studentId }, select: { campusId: true } });
      await assertCampusAccess(actor.role, student.campusId);
    }
    const result = await prisma.$transaction(async (tx) => {
      const copy = await tx.libraryCopy.findUniqueOrThrow({ where: { id: data.copyId }, include: { item: true } });
      if (copy.status !== "AVAILABLE") throw coded("COPY_NOT_AVAILABLE", 409, `Copy is ${copy.status}.`);
      const patronType = await tx.libraryPatronType.findUniqueOrThrow({ where: { id: data.patronTypeId } });
      if (data.studentId) {
        const active = await tx.libraryBorrowing.count({ where: { studentId: data.studentId, status: { in: ["ACTIVE", "OVERDUE"] } } });
        if (active >= patronType.maxActiveBorrows) throw coded("MAX_BORROWS_EXCEEDED", 409, "Patron has reached the active borrowing limit.");
        const fines = await tx.libraryFine.findMany({
          where: { status: "UNPAID", borrowing: { studentId: data.studentId } },
          select: { amount: true },
        });
        const total = fines.reduce((s, f) => s + Number(f.amount.toFixed(2)), 0);
        if (total > libraryFineBlockThreshold()) throw coded("PATRON_HAS_FINES", 409, `Unpaid fines exceed threshold: ₱${total.toFixed(2)}.`);
        const hold = await tx.hold.findFirst({
          where: { studentId: data.studentId, releasedAt: null, severity: "BLOCKING", type: "LIBRARY" },
          select: { id: true },
        });
        if (hold) throw coded("HELD", 409, "Student has a blocking library hold.");
        const generalHold = await tx.hold.findFirst({
          where: { studentId: data.studentId, releasedAt: null, severity: "BLOCKING" },
          select: { blocksJson: true },
        });
        const blocks = (generalHold?.blocksJson as string[] | null) ?? [];
        if (blocks.includes("documents")) throw coded("HELD", 409, "Student has a blocking hold that covers library use.");
      }
      if (data.facultyId) {
        const active = await tx.libraryBorrowing.count({ where: { facultyId: data.facultyId, status: { in: ["ACTIVE", "OVERDUE"] } } });
        if (active >= patronType.maxActiveBorrows) throw coded("MAX_BORROWS_EXCEEDED", 409, "Patron has reached the active borrowing limit.");
      }
      const dueAt = new Date(Date.now() + patronType.maxBorrowDays * 86400000);
      const borrowing = await tx.libraryBorrowing.create({
        data: {
          copyId: data.copyId, patronTypeId: data.patronTypeId,
          studentId: data.studentId ?? null, facultyId: data.facultyId ?? null,
          guestName: data.guestName ?? null, guestContact: data.guestContact ?? null,
          dueAt, recordedById: actor.id,
        },
        select: { id: true },
      });
      await tx.libraryCopy.update({ where: { id: data.copyId }, data: { status: "BORROWED" } });
      await writeAudit({
        actorId: actor.id, action: "library.checkout", entityType: "LibraryBorrowing", entityId: borrowing.id, tx,
        after: { copyId: data.copyId, dueAt: dueAt.toISOString(), patronTypeId: data.patronTypeId },
      });
      return { borrowingId: borrowing.id, dueAt };
    });
    return { ok: true, data: { borrowingId: result.borrowingId, dueAt: result.dueAt.toISOString() } };
  } catch (err) { return fail(err); }
}

export async function checkinCopy(copyId: string): Promise<ActionResult<{ borrowingId: string; fineAssessed: number }>> {
  try {
    const actor = await requireRole("ADMIN", "LIBRARIAN");
    const result = await prisma.$transaction(async (tx) => {
      const borrowing = await tx.libraryBorrowing.findFirst({
        where: { copyId, status: { in: ["ACTIVE", "OVERDUE", "LOST"] } },
        orderBy: { borrowedAt: "desc" },
        include: { patronType: true, copy: { include: { item: true } } },
      });
      if (!borrowing) throw coded("NO_ACTIVE_BORROWING", 404, "No active borrowing for this copy.");
      const now = new Date();
      const claimed = borrowing.status === "LOST";
      let fineAssessed = 0;
      if (!claimed && now > borrowing.dueAt) {
        const days = Math.ceil((now.getTime() - borrowing.dueAt.getTime()) / 86400000);
        fineAssessed = days * Number(borrowing.patronType.finePerDay.toFixed(2));
        if (fineAssessed > 0) {
          await tx.libraryFine.create({
            data: {
              borrowingId: borrowing.id, type: "OVERDUE",
              amount: dec(fineAssessed) as never, assessedById: actor.id,
              notes: `${days} day(s) overdue`,
            },
          });
        }
      }
      await tx.libraryBorrowing.update({
        where: { id: borrowing.id },
        data: { status: claimed ? "CLAIMED_RETURNED" : "RETURNED", returnedAt: now, returnedById: actor.id },
      });
      await tx.libraryCopy.update({
        where: { id: copyId },
        data: { status: "AVAILABLE", condition: claimed ? "FAIR" : undefined },
      });
      await writeAudit({
        actorId: actor.id, action: "library.checkin", entityType: "LibraryBorrowing", entityId: borrowing.id, tx,
        after: { copyId, fineAssessed, claimedReturn: claimed },
      });
      if (fineAssessed > 0) {
        await writeAudit({
          actorId: actor.id, action: "library.fine.assess", entityType: "LibraryFine", entityId: borrowing.id, tx,
          after: { borrowingId: borrowing.id, amount: fineAssessed, type: "OVERDUE" },
        }).catch(() => undefined);
      }
      // Notify reservation queue.
      const reservations = await tx.libraryReservation.findMany({
        where: { itemId: borrowing.copy.itemId, status: "ACTIVE" },
        orderBy: { reservedAt: "asc" },
      });
      for (const r of reservations.slice(0, 3)) {
        await tx.libraryReservation.update({ where: { id: r.id }, data: { notifiedAt: now } });
        if (r.studentId) {
          await notifyStudent(r.studentId, {
            type: "library.reservation.ready",
            title: "Reserved item available",
            body: `"${borrowing.copy.item.title}" is now available. Visit the library within 48 hours.`,
            linkUrl: "/my-library",
          }).catch(() => undefined);
        }
      }
      return { borrowingId: borrowing.id, fineAssessed, studentId: borrowing.studentId };
    });
    if (result.studentId && result.fineAssessed > 0) {
      await notifyStudent(result.studentId, {
        type: "library.fine.assessed",
        title: "Library fine assessed",
        body: `An overdue fine of ₱${result.fineAssessed.toFixed(2)} was assessed. See /my-library to settle.`,
        linkUrl: "/my-library",
      }).catch(() => undefined);
    }
    revalidateTag("library-utilization", "max");
    return { ok: true, data: { borrowingId: result.borrowingId, fineAssessed: result.fineAssessed } };
  } catch (err) { return fail(err); }
}

export async function renewBorrowing(borrowingId: string): Promise<ActionResult<{ dueAt: string }>> {
  try {
    const actor = await requireUser().catch(() => null);
    const borrowing = await prisma.libraryBorrowing.findUniqueOrThrow({
      where: { id: borrowingId },
      include: { patronType: true, copy: { include: { item: true } } },
    });
    const isLibrarian = actor && (actor.role === "LIBRARIAN" || actor.role === "ADMIN");
    const isOwner = actor && ((actor.role === "STUDENT" && borrowing.studentId) || (actor.role === "FACULTY" && borrowing.facultyId));
    if (!isLibrarian && !isOwner) throw new ForbiddenError("Only the librarian or the patron may renew.");
    if (borrowing.status !== "ACTIVE" && borrowing.status !== "OVERDUE") {
      return { ok: false, error: { code: "NOT_ACTIVE", status: 409, message: "Borrowing is not active." } };
    }
    if (borrowing.renewedCount >= borrowing.patronType.maxRenewals) {
      return { ok: false, error: { code: "MAX_RENEWALS_EXCEEDED", status: 409, message: "Maximum renewals reached." } };
    }
    const reserved = await prisma.libraryReservation.count({
      where: { itemId: borrowing.copy.itemId, status: "ACTIVE" },
    });
    if (reserved > 0) {
      return { ok: false, error: { code: "ITEM_RESERVED", status: 409, message: "Another patron has reserved this item." } };
    }
    if (borrowing.studentId) {
      const fines = await prisma.libraryFine.findMany({
        where: { status: "UNPAID", borrowing: { studentId: borrowing.studentId } },
        select: { amount: true },
      });
      const total = fines.reduce((s, f) => s + Number(f.amount.toFixed(2)), 0);
      if (total > libraryFineBlockThreshold()) {
        return { ok: false, error: { code: "PATRON_HAS_FINES", status: 409, message: "Unpaid fines must be settled before renewal." } };
      }
    }
    const dueAt = new Date(borrowing.dueAt.getTime() + borrowing.patronType.maxBorrowDays * 86400000);
    const row = await withAudit(
      { action: "library.renew", entityType: "LibraryBorrowing", roles: ["ADMIN", "LIBRARIAN", "STUDENT", "FACULTY"] },
      async (tx) => {
        const updated = await tx.libraryBorrowing.update({
          where: { id: borrowingId },
          data: { dueAt, renewedCount: { increment: 1 }, status: "ACTIVE" },
          select: { id: true },
        });
        return { entityId: borrowingId, value: updated };
      },
    );
    void row;
    return { ok: true, data: { dueAt: dueAt.toISOString() } };
  } catch (err) { return fail(err); }
}

export async function markBorrowingLost(borrowingId: string, reason: string): Promise<ActionResult<{ id: string; fineAssessed: number }>> {
  try {
    const actor = await requireRole("ADMIN", "LIBRARIAN");
    const { reason: r } = z.object({ reason: z.string().trim().min(1) }).parse({ reason });
    const result = await prisma.$transaction(async (tx) => {
      const borrowing = await tx.libraryBorrowing.findUniqueOrThrow({
        where: { id: borrowingId },
        include: { copy: { include: { item: true } } },
      });
      const replacement = borrowing.copy.item.replacementCost ? Number(borrowing.copy.item.replacementCost.toFixed(2)) : 500;
      await tx.libraryBorrowing.update({ where: { id: borrowingId }, data: { status: "LOST" } });
      await tx.libraryCopy.update({ where: { id: borrowing.copyId }, data: { status: "LOST", condition: "LOST" } });
      await tx.libraryFine.create({
        data: {
          borrowingId, type: "REPLACEMENT", amount: dec(replacement) as never,
          assessedById: actor.id, notes: r,
        },
      });
      await writeAudit({
        actorId: actor.id, action: "library.lost", entityType: "LibraryBorrowing", entityId: borrowingId, tx,
        after: { reason: r, replacementFine: replacement },
      });
      return { fineAssessed: replacement, studentId: borrowing.studentId };
    });
    if (result.studentId) {
      await notifyStudent(result.studentId, {
        type: "library.fine.assessed",
        title: "Lost item replacement fine",
        body: `A replacement fine of ₱${result.fineAssessed.toFixed(2)} was assessed for the lost item.`,
        linkUrl: "/my-library",
      }).catch(() => undefined);
    }
    return { ok: true, data: { id: borrowingId, fineAssessed: result.fineAssessed } };
  } catch (err) { return fail(err); }
}

export async function claimReturn(borrowingId: string, note: string): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireRole("ADMIN", "LIBRARIAN");
    void note;
    const row = await withAudit(
      { action: "library.claim.return", entityType: "LibraryBorrowing", roles: [...LIB] },
      async (tx) => {
        const borrowing = await tx.libraryBorrowing.findUniqueOrThrow({ where: { id: borrowingId } });
        if (borrowing.status !== "LOST") throw coded("NOT_LOST", 409, "Borrowing is not marked lost.");
        await tx.libraryBorrowing.update({ where: { id: borrowingId }, data: { status: "CLAIMED_RETURNED", returnedAt: new Date(), returnedById: actor.id } });
        await tx.libraryCopy.update({ where: { id: borrowing.copyId }, data: { status: "AVAILABLE", condition: "FAIR" } });
        return { entityId: borrowingId, value: { id: borrowingId } };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

// ── Fines ───────────────────────────────────────────────────────────────────

export async function assessFine(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const data = fineAssessmentSchema.parse(input);
    const row = await withAudit(
      { action: "library.fine.assess", entityType: "LibraryFine", roles: [...LIB] },
      async (tx, actor) => {
        const created = await tx.libraryFine.create({
          data: {
            borrowingId: data.borrowingId, type: data.type,
            amount: dec(data.amount) as never, assessedById: actor.id, notes: data.notes ?? null,
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function waiveFine(fineId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const { reason } = fineWaiverSchema.parse(input);
    const row = await withAudit(
      { action: "library.fine.waive", entityType: "LibraryFine", roles: [...LIB] },
      async (tx, actor) => {
        const updated = await tx.libraryFine.update({
          where: { id: fineId },
          data: { status: "WAIVED", waivedAt: new Date(), waivedById: actor.id, waiverReason: reason },
          select: { id: true },
        });
        return { entityId: fineId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function recordFinePayment(fineId: string, paymentReference: string): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = z.object({ paymentReference: z.string().trim().min(1) }).parse({ paymentReference });
    const row = await withAudit(
      { action: "library.fine.pay", entityType: "LibraryFine", roles: [...LIB] },
      async (tx) => {
        const updated = await tx.libraryFine.update({
          where: { id: fineId },
          data: { status: "PAID", paidAt: new Date(), paymentReference: parsed.paymentReference },
          select: { id: true },
        });
        return { entityId: fineId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

// ── Reservations ────────────────────────────────────────────────────────────

export async function reserveItem(input: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireUser();
    const data = reservationSchema.parse(input);
    const patronTypeCode = actor.role === "FACULTY" ? "FACULTY" : "STUDENT";
    if (data.studentId) {
      const patronType = await prisma.libraryPatronType.findUnique({ where: { code: patronTypeCode } });
      const count = await prisma.libraryReservation.count({ where: { studentId: data.studentId, status: "ACTIVE" } });
      if (patronType && count >= patronType.reservationLimit) {
        return { ok: false, error: { code: "RESERVATION_LIMIT", status: 409, message: "Reservation limit reached." } };
      }
    }
    const row = await withAudit(
      { action: "library.reservation.create", entityType: "LibraryReservation", roles: ["ADMIN", "LIBRARIAN", "STUDENT", "FACULTY"] },
      async (tx) => {
        const created = await tx.libraryReservation.create({
          data: {
            itemId: data.itemId, studentId: data.studentId ?? null, facultyId: data.facultyId ?? null,
            guestName: data.guestName ?? null, guestContact: data.guestContact ?? null,
            expiresAt: new Date(Date.now() + 7 * 86400000),
          },
          select: { id: true },
        });
        return { entityId: created.id, value: created };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

export async function fulfillReservation(reservationId: string, copyId: string): Promise<ActionResult<{ borrowingId: string }>> {
  try {
    const actor = await requireRole("ADMIN", "LIBRARIAN");
    const result = await prisma.$transaction(async (tx) => {
      const reservation = await tx.libraryReservation.findUniqueOrThrow({ where: { id: reservationId } });
      if (reservation.status !== "ACTIVE") throw coded("NOT_ACTIVE", 409, "Reservation is not active.");
      const copy = await tx.libraryCopy.findUniqueOrThrow({ where: { id: copyId } });
      if (copy.status !== "AVAILABLE") throw coded("COPY_NOT_AVAILABLE", 409, "Reserved copy is not available.");
      const patronTypeCode = reservation.facultyId ? "FACULTY" : "STUDENT";
      const patronType = await tx.libraryPatronType.findUniqueOrThrow({ where: { code: patronTypeCode } });
      const dueAt = new Date(Date.now() + patronType.maxBorrowDays * 86400000);
      const borrowing = await tx.libraryBorrowing.create({
        data: {
          copyId, patronTypeId: patronType.id,
          studentId: reservation.studentId, facultyId: reservation.facultyId,
          guestName: reservation.guestName, guestContact: reservation.guestContact,
          dueAt, recordedById: actor.id,
        },
        select: { id: true },
      });
      await tx.libraryCopy.update({ where: { id: copyId }, data: { status: "BORROWED" } });
      await tx.libraryReservation.update({
        where: { id: reservationId },
        data: { status: "FULFILLED", fulfilledAt: new Date() },
      });
      await writeAudit({
        actorId: actor.id, action: "library.reservation.fulfill", entityType: "LibraryReservation", entityId: reservationId, tx,
        after: { copyId, borrowingId: borrowing.id },
      });
      return borrowing;
    });
    return { ok: true, data: { borrowingId: result.id } };
  } catch (err) { return fail(err); }
}

export async function cancelReservation(reservationId: string, reason: string): Promise<ActionResult<{ id: string }>> {
  try {
    const { reason: r } = z.object({ reason: z.string().trim().min(1) }).parse({ reason });
    const row = await withAudit(
      { action: "library.reservation.cancel", entityType: "LibraryReservation", roles: ["ADMIN", "LIBRARIAN", "STUDENT", "FACULTY"] },
      async (tx) => {
        const updated = await tx.libraryReservation.update({
          where: { id: reservationId },
          data: { status: "CANCELLED", cancelledAt: new Date(), cancellationReason: r },
          select: { id: true },
        });
        return { entityId: reservationId, value: updated };
      },
    );
    return { ok: true, data: row };
  } catch (err) { return fail(err); }
}

/** Cron-style expiry of stale reservations (48h after availability notification window handled by expiresAt). */
export async function expireReservations(): Promise<{ expired: number }> {
  const due = await prisma.libraryReservation.findMany({
    where: { status: "ACTIVE", expiresAt: { lt: new Date() } },
    take: 200,
  });
  for (const r of due) {
    await prisma.libraryReservation.update({ where: { id: r.id }, data: { status: "EXPIRED" } }).catch(() => undefined);
  }
  return { expired: due.length };
}

export async function notifyStudentOfFine(studentId: string, message: string) {
  await notifyStudent(studentId, {
    type: "library.fine.assessed", title: "Library fine", body: message, linkUrl: "/my-library",
  }).catch(() => undefined);
  void notify;
}
