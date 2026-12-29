"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { addLibraryCopy, archiveLibraryItem, assessFine, cancelReservation, checkinCopy, checkoutCopy, claimReturn, createLibraryItem, fulfillReservation, markBorrowingLost, recordFinePayment, renewBorrowing, reserveItem, waiveFine } from "@/lib/library/actions";
import { createConsultation, createReferral, recordImmunization, sealHealthRecord, unsealHealthRecord, updateReferralOutcome, upsertHealthRecord } from "@/lib/health/actions";
import { assignStudentToRoom, checkInStudent, checkOutStudent, checkInVisitor, checkOutVisitor, createDormitory, createRoom, escalateDormIncident, generateMonthlyBillings, recordDormitoryPayment, reportDormIncident } from "@/lib/dormitory/actions";
import { applyToJob, closeJobPosting, createCareerEvent, createEmployer, createJobPosting, markEventAttendance, recordPlacement, registerForCareerEvent, reviewApplication, verifyEmployer, verifyPlacement } from "@/lib/career/actions";
import { approveOrgBudget, approveOrgEvent, approveOrgRecognition, assignOrgRole, createOrgEvent, joinOrg, leaveOrg, recordOrgEventAttendance, recordOrgTransaction, registerOrg, requestOrgBudget } from "@/lib/orgs/actions";
import { addStudentToTeam, approveFacilityReservation, cancelFacilityReservation, createSportsEvent, createSportsTeam, generateAthleticEligibilityCertificate, recheckAllAthleteEligibility, rejectFacilityReservation, requestFacilityReservation } from "@/lib/athletics/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";
type Res = { ok: boolean; error?: { message: string } };

export function useCampusRun() {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  async function run(label: string, fn: () => Promise<Res>) {
    const res = await fn();
    setMsg(res.ok ? `${label} done.` : res.error?.message ?? "Failed.");
    if (res.ok) { toast.success(label); router.refresh(); }
    else toast.error(res.error?.message ?? "Failed");
    return res;
  }
  return { msg, setMsg, run, router };
}

async function readFile(file: File) {
  return { name: file.name, type: file.type, size: file.size, bytes: Array.from(new Uint8Array(await file.arrayBuffer())) };
}
export { readFile as readCampusFile };

// ── Library ─────────────────────────────────────────────────────────────────

export function CreateLibraryItemForm() {
  const { msg, run } = useCampusRun();
  async function onSubmit(fd: FormData) {
    await run("Item created", () => createLibraryItem({
      accessionNumber: String(fd.get("accessionNumber")), title: String(fd.get("title")),
      author: String(fd.get("author") || ""), isbn: String(fd.get("isbn") || "") || undefined,
      category: String(fd.get("category")), publicationYear: String(fd.get("publicationYear") || "") || undefined,
      replacementCost: String(fd.get("replacementCost") || "") || undefined,
    }));
  }
  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-3">
      <p className="font-semibold sm:col-span-3">Add catalog item</p>
      <label className="block space-y-1 text-sm">Accession no.<Input name="accessionNumber" required /></label>
      <label className="block space-y-1 text-sm">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Author<Input name="author" /></label>
      <label className="block space-y-1 text-sm">ISBN (13 digits)<Input name="isbn" /></label>
      <label className="block space-y-1 text-sm">Category<select name="category" className={selectCls} defaultValue="GENERAL_REFERENCE">{["GENERAL_REFERENCE", "FILIPINIANA", "RESERVE_TEXTBOOK", "PERIODICAL", "THESIS_DISSERTATION", "MULTIMEDIA", "E_RESOURCE", "CHILDREN_YOUNG_ADULT", "SPECIAL_COLLECTION"].map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Year<Input name="publicationYear" type="number" /></label>
      <label className="block space-y-1 text-sm">Replacement cost ₱<Input name="replacementCost" type="number" step="0.01" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create item</Button></div>
    </form>
  );
}

export function AddCopyForm({ itemId }: { itemId: string }) {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      action={async (fd: FormData) => {
        await run("Copy added", () => addLibraryCopy({
          itemId, copyNumber: String(fd.get("copyNumber")), barcodeValue: String(fd.get("barcodeValue")),
          location: String(fd.get("location") || "") || undefined,
        }));
      }}
    >
      <label className="block space-y-1 text-sm">Copy no.<Input name="copyNumber" required className="w-28" /></label>
      <label className="block space-y-1 text-sm">Barcode<Input name="barcodeValue" required className="w-40" /></label>
      <label className="block space-y-1 text-sm">Location<Input name="location" className="w-36" /></label>
      <Button type="submit" size="sm" variant="outline">Add copy</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function ArchiveItemButton({ itemId }: { itemId: string }) {
  const { run } = useCampusRun();
  return (
    <Button size="sm" variant="ghost" onClick={async () => {
      const reason = window.prompt("Archive reason (required)");
      if (!reason?.trim()) return;
      await run("Item archived", () => archiveLibraryItem(itemId, reason));
    }}>Archive</Button>
  );
}

export function CheckoutForm({ patronTypes, students, faculty }: {
  patronTypes: { id: string; code: string }[];
  students: { id: string; label: string }[];
  faculty: { id: string; label: string }[];
}) {
  const { run, msg } = useCampusRun();
  async function onSubmit(fd: FormData) {
    await run("Checked out", () => checkoutCopy({
      copyId: String(fd.get("copyId")), patronTypeId: String(fd.get("patronTypeId")),
      studentId: String(fd.get("studentId") || "") || undefined,
      facultyId: String(fd.get("facultyId") || "") || undefined,
      guestName: String(fd.get("guestName") || "") || undefined,
    }));
  }
  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
      <p className="font-semibold sm:col-span-2">Checkout by barcode</p>
      <label className="block space-y-1 text-sm">Barcode value<Input name="copyId" required placeholder="Scan or type barcode" /></label>
      <label className="block space-y-1 text-sm">Patron type<select name="patronTypeId" required className={selectCls}>{patronTypes.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Student<select name="studentId" className={selectCls} defaultValue=""><option value="">— none —</option>{students.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Faculty<select name="facultyId" className={selectCls} defaultValue=""><option value="">— none —</option>{faculty.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Guest name<Input name="guestName" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-2">{msg}</p>}
      <div className="sm:col-span-2"><Button type="submit" size="sm">Checkout</Button></div>
    </form>
  );
}

export function CheckinForm() {
  const { run, msg } = useCampusRun();
  const [barcode, setBarcode] = useState("");
  async function doCheckin() {
    if (!barcode.trim()) return;
    const res = await run(`Checked in${""}`, () => checkinCopy(barcode.trim()));
    if (res.ok) setBarcode("");
  }
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-md border p-3"
      onSubmit={(e) => { e.preventDefault(); void doCheckin(); }}
    >
      <label className="block space-y-1 text-sm">Barcode (scan or type + Enter)
        <Input value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder="Scan barcode…" autoFocus aria-label="Barcode for check-in" />
      </label>
      <Button type="submit" size="sm">Check in</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function BorrowingActions({ borrowingId, copyId }: { borrowingId: string; copyId: string }) {
  const { run } = useCampusRun();
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Button size="sm" variant="outline" onClick={() => void run("Renewed", () => renewBorrowing(borrowingId))}>Renew</Button>
      <Button size="sm" variant="outline" onClick={() => void run("Checked in", () => checkinCopy(copyId))}>Check in</Button>
      <Button
        size="sm" variant="destructive"
        onClick={async () => {
          const reason = window.prompt("Lost reason (required)");
          if (!reason?.trim()) return;
          await run("Marked lost", () => markBorrowingLost(borrowingId, reason));
        }}
      >
        Mark lost
      </Button>
      <Button
        size="sm" variant="ghost"
        onClick={async () => {
          if (window.confirm("Claim return of a previously lost item?")) {
            await run("Return claimed", () => claimReturn(borrowingId, "Found and returned"));
          }
        }}
      >
        Claim return
      </Button>
    </span>
  );
}

export function FineActions({ fineId }: { fineId: string }) {
  const { run } = useCampusRun();
  return (
    <span className="inline-flex gap-1">
      <Button size="sm" onClick={async () => {
        const ref = window.prompt("Payment reference");
        if (!ref?.trim()) return;
        await run("Fine paid", () => recordFinePayment(fineId, ref));
      }}>Mark paid</Button>
      <Button size="sm" variant="outline" onClick={async () => {
        const reason = window.prompt("Waiver reason (required)");
        if (!reason?.trim()) return;
        await run("Fine waived", () => waiveFine(fineId, { reason }));
      }}>Waive</Button>
    </span>
  );
}

export function AssessFineForm({ borrowings }: { borrowings: { id: string; label: string }[] }) {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-md border p-3"
      action={async (fd: FormData) => {
        await run("Fine assessed", () => assessFine({
          borrowingId: String(fd.get("borrowingId")), type: String(fd.get("type")),
          amount: Number(fd.get("amount")), notes: String(fd.get("notes") || "") || undefined,
        }));
      }}
    >
      <label className="block space-y-1 text-sm">Borrowing<select name="borrowingId" required className={selectCls}>{borrowings.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Type<select name="type" className={selectCls} defaultValue="OVERDUE">{["OVERDUE", "DAMAGE", "LOST_ITEM", "PROCESSING", "REPLACEMENT"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Amount ₱<Input name="amount" type="number" step="0.01" min={0.01} required className="w-28" /></label>
      <label className="block space-y-1 text-sm">Notes<Input name="notes" className="w-44" /></label>
      <Button type="submit" size="sm" variant="outline">Assess fine</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function ReservationActions({ reservationId, copies }: { reservationId: string; copies: { id: string; label: string }[] }) {
  const { run } = useCampusRun();
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <select id={`rsv-${reservationId}`} className={selectCls} aria-label="Copy to fulfill" defaultValue="">
        <option value="" disabled>Select copy</option>
        {copies.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
      </select>
      <Button size="sm" onClick={() => {
        const el = document.getElementById(`rsv-${reservationId}`) as HTMLSelectElement | null;
        if (el?.value) void run("Reservation fulfilled", () => fulfillReservation(reservationId, el.value));
      }}>Fulfill</Button>
      <Button size="sm" variant="ghost" onClick={async () => {
        const reason = window.prompt("Cancellation reason");
        if (reason === null) return;
        await run("Reservation cancelled", () => cancelReservation(reservationId, reason || "Cancelled"));
      }}>Cancel</Button>
    </span>
  );
}

export function ReserveButton({ itemId, studentId }: { itemId: string; studentId?: string }) {
  const { run } = useCampusRun();
  return (
    <Button size="sm" variant="outline" onClick={() => void run("Reserved", () => reserveItem({ itemId, studentId }))}>Reserve</Button>
  );
}

// ── Health ──────────────────────────────────────────────────────────────────

export function HealthRecordForm({ studentId, record }: { studentId: string; record: Record<string, string | null> }) {
  const { run, msg } = useCampusRun();
  async function onSubmit(fd: FormData) {
    await run("Health record saved", () => upsertHealthRecord(studentId, {
      bloodType: String(fd.get("bloodType") || "") || undefined,
      allergies: String(fd.get("allergies") || "") || undefined,
      chronicConditions: String(fd.get("chronicConditions") || "") || undefined,
      medications: String(fd.get("medications") || "") || undefined,
      emergencyContactName: String(fd.get("emergencyContactName") || "") || undefined,
      emergencyContactPhone: String(fd.get("emergencyContactPhone") || "") || undefined,
      insuranceProvider: String(fd.get("insuranceProvider") || "") || undefined,
      insuranceNumber: String(fd.get("insuranceNumber") || "") || undefined,
    }));
  }
  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
      <p className="font-semibold sm:col-span-2">Health profile (confidential — audited with redaction)</p>
      <label className="block space-y-1 text-sm">Blood type<Input name="bloodType" defaultValue={record.bloodType ?? ""} /></label>
      <label className="block space-y-1 text-sm">Allergies<Input name="allergies" defaultValue={record.allergies ?? ""} /></label>
      <label className="block space-y-1 text-sm">Chronic conditions<Input name="chronicConditions" defaultValue={record.chronicConditions ?? ""} /></label>
      <label className="block space-y-1 text-sm">Medications<Input name="medications" defaultValue={record.medications ?? ""} /></label>
      <label className="block space-y-1 text-sm">Emergency contact<Input name="emergencyContactName" defaultValue={record.emergencyContactName ?? ""} /></label>
      <label className="block space-y-1 text-sm">Emergency phone<Input name="emergencyContactPhone" defaultValue={record.emergencyContactPhone ?? ""} /></label>
      <label className="block space-y-1 text-sm">Insurance provider<Input name="insuranceProvider" defaultValue={record.insuranceProvider ?? ""} /></label>
      <label className="block space-y-1 text-sm">Insurance no.<Input name="insuranceNumber" defaultValue={record.insuranceNumber ?? ""} /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-2">{msg}</p>}
      <div className="sm:col-span-2"><Button type="submit" size="sm">Save record</Button></div>
    </form>
  );
}

export function ConsultationForm({ studentId }: { studentId: string }) {
  const { run, msg } = useCampusRun();
  async function onSubmit(fd: FormData) {
    const num = (k: string) => { const v = String(fd.get(k) || ""); return v ? Number(v) : undefined; };
    await run("Consultation recorded", () => createConsultation({
      studentId, chiefComplaint: String(fd.get("chiefComplaint")),
      diagnosis: String(fd.get("diagnosis") || "") || undefined,
      treatment: String(fd.get("treatment") || "") || undefined,
      notes: String(fd.get("notes") || "") || undefined,
      consultationType: String(fd.get("consultationType")),
      referredTo: String(fd.get("referredTo") || "") || undefined,
      vitalSigns: {
        temperature: num("temperature"), bpSystolic: num("bpSystolic"), bpDiastolic: num("bpDiastolic"),
        pulse: num("pulse"), resp: num("resp"), spo2: num("spo2"), weightKg: num("weightKg"), heightCm: num("heightCm"),
      },
    }));
  }
  const vitals: [string, string][] = [["temperature", "Temp °C"], ["bpSystolic", "BP sys"], ["bpDiastolic", "BP dia"], ["pulse", "Pulse"], ["resp", "Resp"], ["spo2", "SpO2%"], ["weightKg", "Weight kg"], ["heightCm", "Height cm"]];
  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-3">
      <p className="font-semibold sm:col-span-3">New consultation</p>
      <label className="block space-y-1 text-sm sm:col-span-2">Chief complaint<Input name="chiefComplaint" required /></label>
      <label className="block space-y-1 text-sm">Type<select name="consultationType" className={selectCls} defaultValue="WALK_IN">{["WALK_IN", "SCHEDULED", "EMERGENCY", "FOLLOW_UP", "VACCINATION_SCREENING"].map((t) => <option key={t}>{t}</option>)}</select></label>
      {vitals.map(([k, label]) => (
        <label key={k} className="block space-y-1 text-sm">{label}<Input name={k} type="number" step="0.1" /></label>
      ))}
      <label className="block space-y-1 text-sm">Diagnosis<Input name="diagnosis" /></label>
      <label className="block space-y-1 text-sm">Treatment<Input name="treatment" /></label>
      <label className="block space-y-1 text-sm">Referred to<Input name="referredTo" /></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Notes<Input name="notes" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Record consultation</Button></div>
    </form>
  );
}

export function ImmunizationForm({ studentId }: { studentId: string }) {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Immunization recorded", () => recordImmunization({
          studentId, vaccineName: String(fd.get("vaccineName")), doseNumber: Number(fd.get("doseNumber") || 1),
          administeredAt: new Date(String(fd.get("administeredAt"))).toISOString(),
          facility: String(fd.get("facility") || "") || undefined, lotNumber: String(fd.get("lotNumber") || "") || undefined,
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">Record immunization</p>
      <label className="block space-y-1 text-sm">Vaccine<Input name="vaccineName" required /></label>
      <label className="block space-y-1 text-sm">Dose<Input name="doseNumber" type="number" min={1} defaultValue={1} /></label>
      <label className="block space-y-1 text-sm">Administered at<Input name="administeredAt" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">Facility<Input name="facility" /></label>
      <label className="block space-y-1 text-sm">Lot no.<Input name="lotNumber" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm" variant="outline">Record</Button></div>
    </form>
  );
}

export function ReferralForm({ studentId }: { studentId: string }) {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Referral created", () => createReferral({
          studentId, referredToFacility: String(fd.get("facility")), referredToDoctor: String(fd.get("doctor") || "") || undefined,
          reason: String(fd.get("reason")), urgency: String(fd.get("urgency")),
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">Create referral</p>
      <label className="block space-y-1 text-sm">Facility<Input name="facility" required /></label>
      <label className="block space-y-1 text-sm">Doctor<Input name="doctor" /></label>
      <label className="block space-y-1 text-sm">Urgency<select name="urgency" className={selectCls} defaultValue="NORMAL">{["NORMAL", "URGENT", "EMERGENCY"].map((u) => <option key={u}>{u}</option>)}</select></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Reason<Input name="reason" required /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm" variant="outline">Create referral</Button></div>
    </form>
  );
}

export function ReferralOutcomeButton({ referralId }: { referralId: string }) {
  const { run } = useCampusRun();
  return (
    <Button size="sm" variant="outline" onClick={async () => {
      const outcome = window.prompt("Outcome (marks referral COMPLETED)");
      if (!outcome?.trim()) return;
      await run("Outcome recorded", () => updateReferralOutcome(referralId, outcome));
    }}>Record outcome</Button>
  );
}

export function SealControls({ studentId, isSealed }: { studentId: string; isSealed: boolean }) {
  const { run, msg } = useCampusRun();
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {!isSealed ? (
        <>
          <Button size="sm" variant="outline" onClick={async () => { const r = window.prompt("Seal reason"); if (r) await run("Seal initiated (Admin)", () => sealHealthRecord(studentId, r, "initiate")); }}>1. Initiate seal (Admin)</Button>
          <Button size="sm" onClick={async () => { const r = window.prompt("Confirm reason"); if (r) await run("Seal confirmed (Health Officer)", () => sealHealthRecord(studentId, r, "confirm")); }}>2. Confirm seal (Health Officer)</Button>
        </>
      ) : (
        <>
          <Button size="sm" variant="outline" onClick={async () => { const r = window.prompt("Unseal reason"); if (r) await run("Unseal initiated (Health Officer)", () => unsealHealthRecord(studentId, r, "initiate")); }}>1. Initiate unseal</Button>
          <Button size="sm" onClick={async () => { const r = window.prompt("Confirm reason"); if (r) await run("Unseal confirmed (Admin)", () => unsealHealthRecord(studentId, r, "confirm")); }}>2. Confirm unseal (Admin)</Button>
        </>
      )}
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

// ── Dormitory ───────────────────────────────────────────────────────────────

export function DormitoryForm() {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Dormitory created", () => createDormitory({
          code: String(fd.get("code")), name: String(fd.get("name")), gender: String(fd.get("gender")),
          capacity: Number(fd.get("capacity")), monthlyRate: Number(fd.get("monthlyRate")),
          securityDeposit: Number(fd.get("securityDeposit") || 0),
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">New dormitory</p>
      <label className="block space-y-1 text-sm">Code<Input name="code" required /></label>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Gender<select name="gender" className={selectCls} defaultValue="COED">{["MALE", "FEMALE", "COED"].map((g) => <option key={g}>{g}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Capacity<Input name="capacity" type="number" min={1} required /></label>
      <label className="block space-y-1 text-sm">Monthly rate ₱<Input name="monthlyRate" type="number" step="0.01" required /></label>
      <label className="block space-y-1 text-sm">Security deposit ₱<Input name="securityDeposit" type="number" step="0.01" defaultValue={0} /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create dormitory</Button></div>
    </form>
  );
}

export function RoomForm({ dormitories }: { dormitories: { id: string; label: string }[] }) {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Room created", () => createRoom({
          dormitoryId: String(fd.get("dormitoryId")), roomNumber: String(fd.get("roomNumber")),
          floor: Number(fd.get("floor") || 1), capacity: Number(fd.get("capacity")),
          roomType: String(fd.get("roomType")), hasAircon: fd.get("hasAircon") === "on",
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">New room</p>
      <label className="block space-y-1 text-sm">Dormitory<select name="dormitoryId" required className={selectCls}>{dormitories.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Room no.<Input name="roomNumber" required /></label>
      <label className="block space-y-1 text-sm">Floor<Input name="floor" type="number" defaultValue={1} /></label>
      <label className="block space-y-1 text-sm">Capacity<Input name="capacity" type="number" min={1} required /></label>
      <label className="block space-y-1 text-sm">Type<select name="roomType" className={selectCls} defaultValue="REGULAR">{["REGULAR", "DOUBLE", "SINGLE", "QUAD", "SUITE"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="inline-flex items-center gap-1 self-end text-sm"><input type="checkbox" name="hasAircon" /> Aircon</label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm" variant="outline">Create room</Button></div>
    </form>
  );
}

export function AssignRoomForm({ rooms, students }: { rooms: { id: string; label: string }[]; students: { id: string; label: string }[] }) {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Student assigned", () => assignStudentToRoom({
          studentId: String(fd.get("studentId")), roomId: String(fd.get("roomId")),
          academicYear: String(fd.get("academicYear")), semester: String(fd.get("semester")),
          bedNumber: String(fd.get("bedNumber") || "") || undefined,
          securityDepositPaid: fd.get("depositPaid") === "on",
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">Assign student to room</p>
      <label className="block space-y-1 text-sm">Student<select name="studentId" required className={selectCls}>{students.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Room<select name="roomId" required className={selectCls}>{rooms.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Academic year<Input name="academicYear" required placeholder="2026-2027" /></label>
      <label className="block space-y-1 text-sm">Semester<Input name="semester" required placeholder="FIRST" /></label>
      <label className="block space-y-1 text-sm">Bed no.<Input name="bedNumber" /></label>
      <label className="inline-flex items-center gap-1 self-end text-sm"><input type="checkbox" name="depositPaid" /> Deposit paid</label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Assign</Button></div>
    </form>
  );
}

export function DormCheckActions({ assignmentId, status }: { assignmentId: string; status: string }) {
  const { run } = useCampusRun();
  return (
    <span className="inline-flex gap-1">
      {status === "RESERVED" && <Button size="sm" onClick={() => void run("Checked in", () => checkInStudent(assignmentId))}>Check in</Button>}
      {status === "CHECKED_IN" && (
        <Button size="sm" variant="outline" onClick={async () => {
          const damageNotes = window.prompt("Damage notes (blank = none)");
          if (damageNotes === null) return;
          await run("Checked out", () => checkOutStudent(assignmentId, damageNotes ? { damageNotes } : {}));
        }}>Check out</Button>
      )}
    </span>
  );
}

export function GenerateBillingsForm() {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-md border p-3"
      action={async (fd: FormData) => {
        await run("Billings generated", () => generateMonthlyBillings({
          academicYear: String(fd.get("academicYear")), semester: String(fd.get("semester")),
          month: new Date(String(fd.get("month"))).toISOString(),
        }));
      }}
    >
      <label className="block space-y-1 text-sm">Academic year<Input name="academicYear" required placeholder="2026-2027" /></label>
      <label className="block space-y-1 text-sm">Semester<Input name="semester" required placeholder="FIRST" /></label>
      <label className="block space-y-1 text-sm">Month<input name="month" type="month" required className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" /></label>
      <Button type="submit" size="sm">Generate billings</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function RecordDormPaymentButton({ billingId }: { billingId: string }) {
  const { run } = useCampusRun();
  return (
    <Button size="sm" onClick={async () => {
      const ref = window.prompt("Payment reference");
      if (!ref?.trim()) return;
      await run("Payment recorded", () => recordDormitoryPayment(billingId, { paymentReference: ref }));
    }}>Record payment</Button>
  );
}

export function ReportIncidentForm({ dormitories, students }: { dormitories: { id: string; label: string }[]; students: { id: string; label: string }[] }) {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Incident reported", () => reportDormIncident({
          dormitoryId: String(fd.get("dormitoryId")), studentId: String(fd.get("studentId")),
          occurredAt: new Date(String(fd.get("occurredAt"))).toISOString(),
          category: String(fd.get("category")), severity: String(fd.get("severity")),
          description: String(fd.get("description")),
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">Report dormitory incident</p>
      <label className="block space-y-1 text-sm">Dormitory<select name="dormitoryId" required className={selectCls}>{dormitories.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Student<select name="studentId" required className={selectCls}>{students.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Occurred at<Input name="occurredAt" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">Category<select name="category" className={selectCls} defaultValue="NOISE">{["CURFEW_VIOLATION", "NOISE", "COMPLAINT", "UNAUTHORIZED_GUEST", "PROPERTY_DAMAGE", "SUBSTANCE_VIOLATION", "SAFETY_VIOLATION", "OTHER"].map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Severity<select name="severity" className={selectCls} defaultValue="MINOR">{["MINOR", "MODERATE", "SERIOUS", "CRITICAL"].map((s) => <option key={s}>{s}</option>)}</select></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Description<Input name="description" required /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Report incident</Button></div>
    </form>
  );
}

export function EscalateButton({ incidentId }: { incidentId: string }) {
  const { run } = useCampusRun();
  return (
    <Button size="sm" variant="destructive" onClick={() => void run("Escalated to conduct", () => escalateDormIncident(incidentId))}>Escalate to conduct</Button>
  );
}

export function VisitorForm({ dormitories, students }: { dormitories: { id: string; label: string }[]; students: { id: string; label: string }[] }) {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Visitor checked in", () => checkInVisitor({
          dormitoryId: String(fd.get("dormitoryId")), studentVisitedId: String(fd.get("studentVisitedId")),
          visitorName: String(fd.get("visitorName")), visitorContact: String(fd.get("visitorContact") || "") || undefined,
          visitorRelation: String(fd.get("visitorRelation") || "") || undefined, purpose: String(fd.get("purpose") || "") || undefined,
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">Visitor check-in</p>
      <label className="block space-y-1 text-sm">Dormitory<select name="dormitoryId" required className={selectCls}>{dormitories.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Visiting student<select name="studentVisitedId" required className={selectCls}>{students.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Visitor name<Input name="visitorName" required /></label>
      <label className="block space-y-1 text-sm">Contact<Input name="visitorContact" /></label>
      <label className="block space-y-1 text-sm">Relation<Input name="visitorRelation" /></label>
      <label className="block space-y-1 text-sm">Purpose<Input name="purpose" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Check in visitor</Button></div>
    </form>
  );
}

export function VisitorCheckoutButton({ visitorId }: { visitorId: string }) {
  const { run } = useCampusRun();
  return <Button size="sm" variant="outline" onClick={() => void run("Visitor checked out", () => checkOutVisitor(visitorId))}>Check out</Button>;
}

// ── Career ──────────────────────────────────────────────────────────────────

export function EmployerForm() {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Employer created", () => createEmployer({
          name: String(fd.get("name")), industry: String(fd.get("industry")),
          contactPersonName: String(fd.get("contactPersonName")), contactEmail: String(fd.get("contactEmail")),
          contactPhone: String(fd.get("contactPhone") || "") || undefined,
          website: String(fd.get("website") || "") || undefined,
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">New employer</p>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Industry<Input name="industry" required /></label>
      <label className="block space-y-1 text-sm">Contact person<Input name="contactPersonName" required /></label>
      <label className="block space-y-1 text-sm">Contact email<Input name="contactEmail" type="email" required /></label>
      <label className="block space-y-1 text-sm">Phone<Input name="contactPhone" /></label>
      <label className="block space-y-1 text-sm">Website<Input name="website" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create employer</Button></div>
    </form>
  );
}

export function VerifyEmployerButton({ employerId }: { employerId: string }) {
  const { run } = useCampusRun();
  return <Button size="sm" onClick={() => void run("Employer verified", () => verifyEmployer(employerId))}>Verify employer</Button>;
}

export function JobPostingForm({ employers }: { employers: { id: string; label: string }[] }) {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Job posting created", () => createJobPosting({
          employerId: String(fd.get("employerId")), title: String(fd.get("title")),
          description: String(fd.get("description")), location: String(fd.get("location") || "") || undefined,
          employmentType: String(fd.get("employmentType")),
          salaryRangeMin: String(fd.get("salaryMin") || "") || undefined,
          salaryRangeMax: String(fd.get("salaryMax") || "") || undefined,
          targetProgramsJson: String(fd.get("programs") || "").split(",").map((s) => s.trim()).filter(Boolean),
          status: String(fd.get("status")),
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">New job posting</p>
      <label className="block space-y-1 text-sm">Employer<select name="employerId" required className={selectCls}>{employers.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Type<select name="employmentType" className={selectCls} defaultValue="FULL_TIME">{["FULL_TIME", "PART_TIME", "INTERNSHIP", "CONTRACT", "PROJECT_BASED", "VOLUNTEER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm sm:col-span-3">Description<Input name="description" required /></label>
      <label className="block space-y-1 text-sm">Location<Input name="location" /></label>
      <label className="block space-y-1 text-sm">Salary min ₱<Input name="salaryMin" type="number" step="0.01" /></label>
      <label className="block space-y-1 text-sm">Salary max ₱<Input name="salaryMax" type="number" step="0.01" /></label>
      <label className="block space-y-1 text-sm">Target programs (comma list)<Input name="programs" /></label>
      <label className="block space-y-1 text-sm">Status<select name="status" className={selectCls} defaultValue="DRAFT"><option value="DRAFT">DRAFT</option><option value="ACTIVE">ACTIVE</option></select></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create posting</Button></div>
    </form>
  );
}

export function ApplyJobForm({ jobPostingId }: { jobPostingId: string }) {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      action={async (fd: FormData) => {
        await run("Application submitted", () => applyToJob(jobPostingId, {
          resumeBlobUrl: String(fd.get("resumeBlobUrl")), coverLetter: String(fd.get("coverLetter") || "") || undefined,
        }));
      }}
    >
      <label className="block space-y-1 text-sm">Resume URL<Input name="resumeBlobUrl" required className="w-56" placeholder="/uploads/resume.pdf" /></label>
      <label className="block space-y-1 text-sm">Cover letter<Input name="coverLetter" className="w-56" /></label>
      <Button type="submit" size="sm">Apply</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function ReviewApplicationButton({ applicationId }: { applicationId: string }) {
  const { run } = useCampusRun();
  return (
    <span className="inline-flex items-center gap-1">
      <select id={`rev-${applicationId}`} className={selectCls} aria-label="Review status" defaultValue="SHORTLISTED">
        {["UNDER_REVIEW", "SHORTLISTED", "INTERVIEWED", "OFFERED", "HIRED", "REJECTED"].map((s) => <option key={s}>{s}</option>)}
      </select>
      <Button size="sm" variant="outline" onClick={() => {
        const el = document.getElementById(`rev-${applicationId}`) as HTMLSelectElement | null;
        if (el) void run("Application reviewed", () => reviewApplication(applicationId, { status: el.value }));
      }}>Set status</Button>
    </span>
  );
}

export function CareerEventForm() {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Event created", () => createCareerEvent({
          title: String(fd.get("title")), eventType: String(fd.get("eventType")),
          eventDate: new Date(String(fd.get("eventDate"))).toISOString(),
          venue: String(fd.get("venue") || "") || undefined,
          capacity: String(fd.get("capacity") || "") || undefined,
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">New career event</p>
      <label className="block space-y-1 text-sm">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Type<select name="eventType" className={selectCls} defaultValue="JOB_FAIR">{["JOB_FAIR", "COMPANY_TALK", "WORKSHOP", "CAREER_ORIENTATION", "ALUMNI_PANEL", "RECRUITMENT_DRIVE", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Date<Input name="eventDate" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">Venue<Input name="venue" /></label>
      <label className="block space-y-1 text-sm">Capacity<Input name="capacity" type="number" min={1} /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create event</Button></div>
    </form>
  );
}

export function PlacementForm({ students }: { students: { id: string; label: string }[] }) {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Placement recorded", () => recordPlacement({
          studentId: String(fd.get("studentId")), employerName: String(fd.get("employerName")),
          jobTitle: String(fd.get("jobTitle")), employmentType: String(fd.get("employmentType")),
          startDate: new Date(String(fd.get("startDate"))).toISOString(),
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">Record placement</p>
      <label className="block space-y-1 text-sm">Student<select name="studentId" required className={selectCls}>{students.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Employer<Input name="employerName" required /></label>
      <label className="block space-y-1 text-sm">Job title<Input name="jobTitle" required /></label>
      <label className="block space-y-1 text-sm">Type<select name="employmentType" className={selectCls} defaultValue="FULL_TIME">{["FULL_TIME", "PART_TIME", "INTERNSHIP", "CONTRACT", "PROJECT_BASED", "VOLUNTEER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Start date<Input name="startDate" type="date" required /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Record placement</Button></div>
    </form>
  );
}

export function RegisterEventButton({ eventId }: { eventId: string }) {
  const { run } = useCampusRun();
  return <Button size="sm" variant="outline" onClick={() => void run("Registered", () => registerForCareerEvent(eventId))}>Register</Button>;
}

export function ClosePostingButton({ jobPostingId }: { jobPostingId: string }) {
  const { run } = useCampusRun();
  return <Button size="sm" variant="ghost" onClick={() => void run("Posting closed", () => closeJobPosting(jobPostingId))}>Close</Button>;
}

export function VerifyPlacementButton({ placementId }: { placementId: string }) {
  const { run } = useCampusRun();
  return <Button size="sm" variant="outline" onClick={() => void run("Placement verified", () => verifyPlacement(placementId))}>Verify</Button>;
}

export function MarkAttendanceButton({ eventId, studentIds }: { eventId: string; studentIds: string[] }) {
  const { run } = useCampusRun();
  return <Button size="sm" variant="outline" onClick={() => void run("Attendance marked", () => markEventAttendance(eventId, studentIds))}>Mark all attended</Button>;
}

// ── Orgs ────────────────────────────────────────────────────────────────────

export function RegisterOrgForm({ advisers }: { advisers: { id: string; label: string }[] }) {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Org registered (pending adviser confirmation)", () => registerOrg({
          code: String(fd.get("code")), name: String(fd.get("name")), category: String(fd.get("category")),
          adviserId: String(fd.get("adviserId")), academicYear: String(fd.get("academicYear")),
          constitutionBlobUrl: String(fd.get("constitution") || "") || undefined,
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">Register student organization</p>
      <label className="block space-y-1 text-sm">Code (UPPERCASE)<Input name="code" required /></label>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Category<select name="category" className={selectCls} defaultValue="ACADEMIC">{["ACADEMIC", "CULTURAL", "RELIGIOUS", "SPORTS", "POLITICAL", "SERVICE", "SPECIAL_INTEREST", "STUDENT_GOVERNMENT", "MEDIA"].map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Adviser<select name="adviserId" required className={selectCls}>{advisers.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Academic year<Input name="academicYear" required placeholder="2026-2027" /></label>
      <label className="block space-y-1 text-sm">Constitution URL<Input name="constitution" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Register org</Button></div>
    </form>
  );
}

export function OrgRecognitionButtons({ orgId }: { orgId: string }) {
  const { run } = useCampusRun();
  return (
    <span className="inline-flex gap-1">
      <Button size="sm" variant="outline" onClick={() => void run("Adviser confirmation recorded", () => approveOrgRecognition(orgId, "adviser"))}>Adviser confirm</Button>
      <Button size="sm" onClick={() => void run("Org recognized", () => approveOrgRecognition(orgId, "coordinator"))}>Coordinator recognize</Button>
    </span>
  );
}

export function JoinLeaveButtons({ orgId, joined }: { orgId: string; joined: boolean }) {
  const { run } = useCampusRun();
  return joined ? (
    <Button size="sm" variant="ghost" onClick={() => void run("Left org", () => leaveOrg(orgId))}>Leave org</Button>
  ) : (
    <Button size="sm" onClick={() => void run("Joined org", () => joinOrg(orgId))}>Join org</Button>
  );
}

export function AssignRoleControl({ membershipId }: { membershipId: string }) {
  const { run } = useCampusRun();
  return (
    <span className="inline-flex items-center gap-1">
      <select id={`role-${membershipId}`} className={selectCls} aria-label="Assign role" defaultValue="OFFICER">
        {["MEMBER", "OFFICER", "PRESIDENT", "VICE_PRESIDENT", "SECRETARY", "TREASURER", "AUDITOR"].map((r) => <option key={r}>{r}</option>)}
      </select>
      <Button size="sm" variant="outline" onClick={() => {
        const el = document.getElementById(`role-${membershipId}`) as HTMLSelectElement | null;
        if (el) void run("Role assigned", () => assignOrgRole(membershipId, el.value));
      }}>Assign</Button>
    </span>
  );
}

export function OrgEventForm({ orgId }: { orgId: string }) {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Event proposed", () => createOrgEvent({
          orgId, title: String(fd.get("title")), eventDate: new Date(String(fd.get("eventDate"))).toISOString(),
          venue: String(fd.get("venue") || "") || undefined,
          expectedAttendees: String(fd.get("expectedAttendees") || "") || undefined,
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">Propose org event</p>
      <label className="block space-y-1 text-sm sm:col-span-2">Title<Input name="title" required /></label>
      <label className="block space-y-1 text-sm">Date<Input name="eventDate" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">Venue<Input name="venue" /></label>
      <label className="block space-y-1 text-sm">Expected attendees<Input name="expectedAttendees" type="number" min={1} /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm" variant="outline">Propose event</Button></div>
    </form>
  );
}

export function OrgEventApproveButtons({ eventId }: { eventId: string }) {
  const { run } = useCampusRun();
  return (
    <span className="inline-flex gap-1">
      <Button size="sm" variant="outline" onClick={() => void run("Adviser approval recorded", () => approveOrgEvent(eventId, "adviser"))}>Adviser approve</Button>
      <Button size="sm" onClick={() => void run("Event approved", () => approveOrgEvent(eventId, "coordinator"))}>Coordinator approve</Button>
    </span>
  );
}

export function OrgBudgetForm({ orgId }: { orgId: string }) {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-md border p-3"
      action={async (fd: FormData) => {
        await run("Budget requested", () => requestOrgBudget({
          orgId, academicYear: String(fd.get("academicYear")), semester: String(fd.get("semester")),
          allocatedAmount: Number(fd.get("allocatedAmount")),
        }));
      }}
    >
      <label className="block space-y-1 text-sm">Academic year<Input name="academicYear" required placeholder="2026-2027" /></label>
      <label className="block space-y-1 text-sm">Semester<Input name="semester" required placeholder="FIRST" /></label>
      <label className="block space-y-1 text-sm">Allocation ₱<Input name="allocatedAmount" type="number" step="0.01" min={0.01} required /></label>
      <Button type="submit" size="sm" variant="outline">Request budget</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function ApproveBudgetButton({ budgetId }: { budgetId: string }) {
  const { run } = useCampusRun();
  return <Button size="sm" onClick={() => void run("Budget approved", () => approveOrgBudget(budgetId))}>Approve budget</Button>;
}

export function OrgTransactionForm({ budgetId }: { budgetId: string }) {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      action={async (fd: FormData) => {
        await run("Transaction recorded", () => recordOrgTransaction({
          budgetId, type: String(fd.get("type")), amount: Number(fd.get("amount")),
          description: String(fd.get("description")),
          receiptBlobUrl: String(fd.get("receipt") || "") || undefined,
          transactionDate: new Date(String(fd.get("transactionDate") || new Date().toISOString())).toISOString(),
        }));
      }}
    >
      <label className="block space-y-1 text-sm">Type<select name="type" className={selectCls} defaultValue="EXPENSE"><option>EXPENSE</option><option>INCOME</option></select></label>
      <label className="block space-y-1 text-sm">Amount ₱<Input name="amount" type="number" step="0.01" min={0.01} required /></label>
      <label className="block space-y-1 text-sm">Description<Input name="description" required className="w-48" /></label>
      <label className="block space-y-1 text-sm">Receipt URL (≥₱1,000)<Input name="receipt" className="w-40" /></label>
      <label className="block space-y-1 text-sm">Date<Input name="transactionDate" type="date" /></label>
      <Button type="submit" size="sm" variant="outline">Record</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function OrgAttendanceButton({ eventId, studentIds }: { eventId: string; studentIds: string[] }) {
  const { run } = useCampusRun();
  return <Button size="sm" variant="outline" onClick={() => void run("Attendance recorded", () => recordOrgEventAttendance(eventId, studentIds))}>Record attendance (all members)</Button>;
}

// ── Athletics ───────────────────────────────────────────────────────────────

export function SportsTeamForm({ coaches }: { coaches: { id: string; label: string }[] }) {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Team created", () => createSportsTeam({
          sport: String(fd.get("sport")), category: String(fd.get("category")), name: String(fd.get("name")),
          coachId: String(fd.get("coachId") || "") || undefined, academicYear: String(fd.get("academicYear")),
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">New sports team</p>
      <label className="block space-y-1 text-sm">Sport<Input name="sport" required /></label>
      <label className="block space-y-1 text-sm">Category<select name="category" className={selectCls} defaultValue="VARSITY">{["VARSITY", "JUNIOR_VARSITY", "CLUB", "INTRAMURAL"].map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Coach<select name="coachId" className={selectCls} defaultValue=""><option value="">— none —</option>{coaches.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Academic year<Input name="academicYear" required placeholder="2026-2027" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create team</Button></div>
    </form>
  );
}

export function AddToTeamForm({ teamId, students }: { teamId: string; students: { id: string; label: string }[] }) {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-md border p-3"
      action={async (fd: FormData) => {
        await run("Student added (eligibility checked)", () => addStudentToTeam({
          teamId, studentId: String(fd.get("studentId")),
          position: String(fd.get("position") || "") || undefined, jerseyNumber: String(fd.get("jerseyNumber") || "") || undefined,
        }));
      }}
    >
      <label className="block space-y-1 text-sm">Student<select name="studentId" required className={selectCls}>{students.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Position<Input name="position" /></label>
      <label className="block space-y-1 text-sm">Jersey no.<Input name="jerseyNumber" className="w-24" /></label>
      <Button type="submit" size="sm">Add to team</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function RecheckEligibilityButton({ teamId }: { teamId: string }) {
  const { run, msg } = useCampusRun();
  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" variant="outline" onClick={() => void run("Eligibility rechecked", () => recheckAllAthleteEligibility(teamId))}>Recheck all eligibility</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function EligibilityCertButton({ studentId }: { studentId: string }) {
  const { run } = useCampusRun();
  return <Button size="sm" variant="ghost" onClick={() => void run("Certificate generated", () => generateAthleticEligibilityCertificate(studentId))}>Certificate</Button>;
}

export function SportsEventForm() {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Sports event created", () => createSportsEvent({
          name: String(fd.get("name")), eventType: String(fd.get("eventType")), sport: String(fd.get("sport")),
          eventDate: new Date(String(fd.get("eventDate"))).toISOString(),
          venue: String(fd.get("venue") || "") || undefined, organizer: String(fd.get("organizer") || "") || undefined,
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">New sports event</p>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Type<select name="eventType" className={selectCls} defaultValue="LEAGUE_GAME">{["LEAGUE_GAME", "TOURNAMENT", "TRYOUT", "INTERCOLLEGIATE", "NATIONAL_QUALIFIER", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Sport<Input name="sport" required /></label>
      <label className="block space-y-1 text-sm">Date<Input name="eventDate" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">Venue<Input name="venue" /></label>
      <label className="block space-y-1 text-sm">Organizer<Input name="organizer" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create event</Button></div>
    </form>
  );
}

export function FacilityReservationForm() {
  const { run, msg } = useCampusRun();
  return (
    <form
      className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
      action={async (fd: FormData) => {
        await run("Reservation requested", () => requestFacilityReservation({
          facilityName: String(fd.get("facilityName")), purpose: String(fd.get("purpose")),
          startDateTime: new Date(String(fd.get("start"))).toISOString(),
          endDateTime: new Date(String(fd.get("end"))).toISOString(),
        }));
      }}
    >
      <p className="font-semibold sm:col-span-3">Request facility</p>
      <label className="block space-y-1 text-sm">Facility<Input name="facilityName" required placeholder="Gymnasium Court A" /></label>
      <label className="block space-y-1 text-sm">Purpose<Input name="purpose" required /></label>
      <label className="block space-y-1 text-sm">Start<Input name="start" type="datetime-local" required /></label>
      <label className="block space-y-1 text-sm">End<Input name="end" type="datetime-local" required /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm" variant="outline">Request reservation</Button></div>
    </form>
  );
}

export function FacilityDecisionButtons({ reservationId }: { reservationId: string }) {
  const { run } = useCampusRun();
  return (
    <span className="inline-flex gap-1">
      <Button size="sm" onClick={() => void run("Reservation approved", () => approveFacilityReservation(reservationId))}>Approve</Button>
      <Button size="sm" variant="outline" onClick={async () => {
        const reason = window.prompt("Rejection reason");
        if (reason?.trim()) await run("Reservation rejected", () => rejectFacilityReservation(reservationId, reason));
      }}>Reject</Button>
      <Button size="sm" variant="ghost" onClick={() => void run("Reservation cancelled", () => cancelFacilityReservation(reservationId))}>Cancel</Button>
    </span>
  );
}
