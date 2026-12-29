"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  saveApplicantEducation, saveApplicantGuardian, saveDraftApplication,
  startApplication, submitApplication, uploadApplicationDocument, withdrawApplication,
} from "@/lib/admissions/actions-public";
import { acceptOffer, declineOffer } from "@/lib/admissions/offers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";
const inputCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";

export function StartApplicationForm({ cycles, programs }: { cycles: { id: string; label: string; code: string }[]; programs: string[] }) {
  const router = useRouter();
  const [done, setDone] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(formData: FormData) {
    setBusy(true);
    setMsg(null);
    const res = await startApplication({
      email: String(formData.get("email")),
      firstName: String(formData.get("firstName")),
      lastName: String(formData.get("lastName")),
      dateOfBirth: new Date(String(formData.get("dateOfBirth"))).toISOString(),
      program: String(formData.get("program")),
      cycleId: String(formData.get("cycleId")),
    });
    setBusy(false);
    if (!res.ok) return setMsg(res.error.message);
    setDone(true);
    router.refresh();
  }

  if (done) {
    return (
      <div className="rounded-md border p-4 text-sm" role="status">
        <p className="font-medium">Check your email</p>
        <p className="text-muted-foreground">We sent your secure portal link. If you already started an application, that email explains how to continue.</p>
      </div>
    );
  }
  return (
    <form action={onSubmit} className="grid gap-3 rounded-md border p-4 sm:grid-cols-2">
      <label className="block space-y-1 text-sm">Email<Input name="email" type="email" required /></label>
      <label className="block space-y-1 text-sm">Date of birth<Input name="dateOfBirth" type="date" required /></label>
      <label className="block space-y-1 text-sm">First name<Input name="firstName" required /></label>
      <label className="block space-y-1 text-sm">Last name<Input name="lastName" required /></label>
      <label className="block space-y-1 text-sm">Program
        <select name="program" required className={selectCls} defaultValue="">
          <option value="" disabled>Select program</option>
          {programs.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </label>
      <label className="block space-y-1 text-sm">Admission cycle
        <select name="cycleId" required className={selectCls} defaultValue="">
          <option value="" disabled>Select cycle</option>
          {cycles.map((c) => <option key={c.id} value={c.id}>{c.label} ({c.code})</option>)}
        </select>
      </label>
      {msg && <p className="text-sm text-destructive sm:col-span-2">{msg}</p>}
      <div className="sm:col-span-2"><Button type="submit" disabled={busy}>{busy ? "Starting…" : "Start application"}</Button></div>
    </form>
  );
}

export function ProfileForm({ token, applicationId, applicant, application }: {
  token: string;
  applicationId: string;
  applicant: Record<string, string | null>;
  application: { program: string; applicantType: string; yearLevel: number };
}) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  void applicationId;
  async function onSave(formData: FormData) {
    const res = await saveDraftApplication(token, {
      firstName: String(formData.get("firstName")),
      middleName: String(formData.get("middleName") || "") || undefined,
      lastName: String(formData.get("lastName")),
      dateOfBirth: String(formData.get("dateOfBirth")) || undefined,
      gender: String(formData.get("gender")),
      mobileNumber: String(formData.get("mobileNumber") || "") || undefined,
      address: String(formData.get("address") || "") || undefined,
      city: String(formData.get("city") || "") || undefined,
      province: String(formData.get("province") || "") || undefined,
      region: String(formData.get("region") || "") || undefined,
      lrn: String(formData.get("lrn") || "") || undefined,
      nationality: String(formData.get("nationality") || "") || undefined,
      isInternational: formData.get("isInternational") === "on",
      passportNumber: String(formData.get("passportNumber") || "") || undefined,
      application: {
        program: String(formData.get("program")),
        applicantType: String(formData.get("applicantType")),
        yearLevel: Number(formData.get("yearLevel") || 1),
      },
    });
    setMsg(res.ok ? "Saved." : res.error.message);
    if (res.ok) router.refresh();
  }
  return (
    <form action={onSave} className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
      <label className="block space-y-1 text-sm">First name<Input name="firstName" required defaultValue={applicant.firstName ?? ""} /></label>
      <label className="block space-y-1 text-sm">Last name<Input name="lastName" required defaultValue={applicant.lastName ?? ""} /></label>
      <label className="block space-y-1 text-sm">Middle name<Input name="middleName" defaultValue={applicant.middleName ?? ""} /></label>
      <label className="block space-y-1 text-sm">Date of birth<Input name="dateOfBirth" type="date" defaultValue={applicant.dateOfBirth?.slice(0, 10) ?? ""} /></label>
      <label className="block space-y-1 text-sm">Gender<select name="gender" className={selectCls} defaultValue={applicant.gender ?? "OTHER"}><option>MALE</option><option>FEMALE</option><option>OTHER</option></select></label>
      <label className="block space-y-1 text-sm">LRN (12 digits)<Input name="lrn" defaultValue={applicant.lrn ?? ""} /></label>
      <label className="block space-y-1 text-sm">Mobile<Input name="mobileNumber" defaultValue={applicant.mobileNumber ?? ""} /></label>
      <label className="block space-y-1 text-sm">Nationality<Input name="nationality" defaultValue={applicant.nationality ?? "Filipino"} /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Address<Input name="address" defaultValue={applicant.address ?? ""} /></label>
      <label className="block space-y-1 text-sm">City<Input name="city" defaultValue={applicant.city ?? ""} /></label>
      <label className="block space-y-1 text-sm">Province<Input name="province" defaultValue={applicant.province ?? ""} /></label>
      <label className="block space-y-1 text-sm">Region<Input name="region" required defaultValue={applicant.region ?? ""} /></label>
      <label className="inline-flex items-center gap-1 text-sm"><input type="checkbox" name="isInternational" defaultChecked={applicant.isInternational === "true"} /> International applicant</label>
      <label className="block space-y-1 text-sm">Passport no.<Input name="passportNumber" defaultValue={applicant.passportNumber ?? ""} /></label>
      <label className="block space-y-1 text-sm">Program<Input name="program" required defaultValue={application.program} /></label>
      <label className="block space-y-1 text-sm">Applicant type
        <select name="applicantType" className={selectCls} defaultValue={application.applicantType}>
          {["FRESHMEN", "TRANSFER", "SHIFTEE", "SECOND_DEGREE", "INTERNATIONAL", "RETURNEE", "CROSS_ENROLLEE"].map((t) => <option key={t}>{t}</option>)}
        </select>
      </label>
      <label className="block space-y-1 text-sm">Year level<Input name="yearLevel" type="number" min={1} max={6} defaultValue={application.yearLevel} /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-2">{msg}</p>}
      <div className="sm:col-span-2"><Button type="submit" size="sm">Save profile</Button></div>
    </form>
  );
}

export function DocumentUploadWidget({ token, applicationId, documentCode, label }: { token: string; applicationId: string; documentCode: string; label: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(file: File | null) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { setMsg("File exceeds 10 MB."); return; }
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) { setMsg("Only PDF, JPG, or PNG files are accepted."); return; }
    setBusy(true);
    setMsg(null);
    const bytes = Array.from(new Uint8Array(await file.arrayBuffer()));
    const res = await uploadApplicationDocument(token, applicationId, documentCode, { name: file.name, type: file.type, size: file.size, bytes });
    setBusy(false);
    setMsg(res.ok ? `Uploaded ${label}.` : res.error.message);
    if (res.ok) router.refresh();
  }

  return (
    <span className="inline-flex items-center gap-2">
      <input
        type="file" accept="application/pdf,image/jpeg,image/png" aria-label={`Upload ${label}`}
        disabled={busy}
        onChange={(e) => void onFile(e.target.files?.[0] ?? null)}
        className="text-sm"
      />
      {busy && <span className="text-xs text-muted-foreground">Uploading…</span>}
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function EducationForm({ token }: { token: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  async function onSave(formData: FormData) {
    const res = await saveApplicantEducation(token, {
      level: String(formData.get("level")),
      institutionName: String(formData.get("institutionName")),
      institutionAddress: String(formData.get("institutionAddress") || "") || undefined,
      programCompleted: String(formData.get("programCompleted") || "") || undefined,
      yearGraduated: String(formData.get("yearGraduated") || "") || undefined,
      generalAverage: String(formData.get("generalAverage") || "") || undefined,
      honors: String(formData.get("honors") || "") || undefined,
    });
    setMsg(res.ok ? "Saved." : res.error.message);
    if (res.ok) router.refresh();
  }
  return (
    <form action={onSave} className="grid gap-2 rounded-md border p-3 sm:grid-cols-3">
      <label className="block space-y-1 text-sm">Level<select name="level" className={selectCls} defaultValue="SENIOR_HIGH">{["JUNIOR_HIGH", "SENIOR_HIGH", "SHS", "STRAND", "COLLEGE", "GRADUATE"].map((l) => <option key={l}>{l}</option>)}</select></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Institution<Input name="institutionName" required /></label>
      <label className="block space-y-1 text-sm">Address<Input name="institutionAddress" /></label>
      <label className="block space-y-1 text-sm">Program completed<Input name="programCompleted" /></label>
      <label className="block space-y-1 text-sm">Year graduated<Input name="yearGraduated" type="number" /></label>
      <label className="block space-y-1 text-sm">General average (0–100)<Input name="generalAverage" type="number" step="0.01" /></label>
      <label className="block space-y-1 text-sm">Honors<Input name="honors" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Add education</Button></div>
    </form>
  );
}

export function GuardianForm({ token }: { token: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  async function onSave(formData: FormData) {
    const res = await saveApplicantGuardian(token, {
      firstName: String(formData.get("firstName")),
      lastName: String(formData.get("lastName")),
      relationship: String(formData.get("relationship")),
      email: String(formData.get("email") || "") || undefined,
      phone: String(formData.get("phone") || "") || undefined,
      isPrimary: formData.get("isPrimary") === "on",
    });
    setMsg(res.ok ? "Saved." : res.error.message);
    if (res.ok) router.refresh();
  }
  return (
    <form action={onSave} className="grid gap-2 rounded-md border p-3 sm:grid-cols-3">
      <label className="block space-y-1 text-sm">First name<Input name="firstName" required /></label>
      <label className="block space-y-1 text-sm">Last name<Input name="lastName" required /></label>
      <label className="block space-y-1 text-sm">Relationship<Input name="relationship" required placeholder="Mother" /></label>
      <label className="block space-y-1 text-sm">Email<Input name="email" type="email" /></label>
      <label className="block space-y-1 text-sm">Phone<Input name="phone" /></label>
      <label className="inline-flex items-center gap-1 text-sm"><input type="checkbox" name="isPrimary" /> Primary guardian</label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Add guardian</Button></div>
    </form>
  );
}

export function SubmitWithdrawActions({ token, applicationId, status }: { token: string; applicationId: string; status: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const editable = ["DRAFT", "DOCUMENTS_INCOMPLETE"].includes(status);
  const withdrawable = ["SUBMITTED", "UNDER_REVIEW", "DOCUMENTS_INCOMPLETE", "EXAM_SCHEDULED", "EXAM_COMPLETED", "INTERVIEW_SCHEDULED", "INTERVIEW_COMPLETED", "FOR_DECISION", "WAITLISTED", "OFFER_ISSUED"].includes(status);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {editable && (
          <Button
            onClick={async () => {
              const res = await submitApplication(token, applicationId);
              setMsg(res.ok ? `Submitted (${res.data.applicationNumber}).` : res.error.message);
              if (res.ok) router.refresh();
            }}
          >
            Submit application
          </Button>
        )}
        {withdrawable && (
          <Button
            variant="destructive"
            onClick={async () => {
              const reason = window.prompt("Withdrawal reason (required)");
              if (!reason?.trim()) return;
              const res = await withdrawApplication(token, applicationId, { reason });
              setMsg(res.ok ? "Application withdrawn." : res.error.message);
              if (res.ok) router.refresh();
            }}
          >
            Withdraw application
          </Button>
        )}
      </div>
      {msg && <p className="text-sm text-muted-foreground" role="alert">{msg}</p>}
    </div>
  );
}

export function OfferResponseActions({ token, applicationId, expired }: { token: string; applicationId: string; expired: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (expired) return <p className="text-sm text-muted-foreground">This offer has expired.</p>;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const res = await acceptOffer(token, applicationId, {});
            setBusy(false);
            setMsg(res.ok ? "Offer accepted. Welcome aboard!" : res.error.message);
            if (res.ok) { toast.success("Offer accepted"); router.refresh(); }
          }}
        >
          Accept offer
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={async () => {
            const reason = window.prompt("Reason for declining (required)");
            if (!reason?.trim()) return;
            setBusy(true);
            const res = await declineOffer(token, applicationId, { reason });
            setBusy(false);
            setMsg(res.ok ? "Offer declined." : res.error.message);
            if (res.ok) router.refresh();
          }}
        >
          Decline offer
        </Button>
      </div>
      {msg && <p className="text-sm text-muted-foreground" role="alert">{msg}</p>}
    </div>
  );
}

export { inputCls };
