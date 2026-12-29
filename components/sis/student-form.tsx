"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { studentCreateSchema } from "@/lib/sis/schemas";
import { correctStudentIdentifier, createStudent, updateStudent } from "@/lib/sis/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type StudentFormInitial = {
  id: string;
  studentId: string;
  lrn: string;
  firstName: string;
  middleName?: string | null;
  lastName: string;
  suffix?: string | null;
  email: string;
  phone?: string | null;
  address?: string | null;
  dateOfBirth: string; // ISO
  gender: string;
  program: string;
  curriculumVersion: string;
  yearLevel: number;
  status?: string;
};

const fieldCls = "block space-y-1 text-sm font-medium";
const selectCls =
  "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

function Fieldset({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-3 rounded-md border p-4">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

export function StudentForm({
  mode,
  initial,
  canCorrectIdentifier,
}: {
  mode: "create" | "edit";
  initial?: StudentFormInitial;
  canCorrectIdentifier?: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ id: string; studentId: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [correctOpen, setCorrectOpen] = useState(false);
  const [corrReason, setCorrReason] = useState("");
  const [corrLrn, setCorrLrn] = useState("");
  const [corrStudentId, setCorrStudentId] = useState("");
  const [corrMsg, setCorrMsg] = useState<string | null>(null);

  async function onSubmit(formData: FormData) {
    setError(null);
    setFieldErrors({});
    const raw = Object.fromEntries(formData.entries());
    const parsed = studentCreateSchema.safeParse({
      ...raw,
      yearLevel: Number(raw.yearLevel),
      dateOfBirth: raw.dateOfBirth ? new Date(String(raw.dateOfBirth)) : undefined,
      middleName: raw.middleName || undefined,
      suffix: raw.suffix || undefined,
      phone: raw.phone || undefined,
      address: raw.address || undefined,
    });
    if (!parsed.success) {
      const map: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        map[key] ??= issue.message;
      }
      setFieldErrors(map);
      return;
    }
    setBusy(true);
    try {
      if (mode === "create") {
        const res = await createStudent(parsed.data);
        if (!res.ok) return setError(res.error.message);
        setCreated(res.data);
      } else {
        const res = await updateStudent(initial!.id, parsed.data);
        if (!res.ok) return setError(res.error.message);
        router.push(`/students/${initial!.id}`);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function onCorrect() {
    if (!initial) return;
    setCorrMsg(null);
    const res = await correctStudentIdentifier(initial.id, {
      reason: corrReason,
      ...(corrLrn ? { lrn: corrLrn } : {}),
      ...(corrStudentId ? { studentId: corrStudentId } : {}),
    });
    if (!res.ok) setCorrMsg(res.error.message);
    else {
      setCorrMsg("Identifier corrected (audited).");
      router.refresh();
    }
  }

  if (created) {
    return (
      <div className="space-y-3 rounded-md border p-4">
        <p className="text-sm">
          Student created. Institutional ID:{" "}
          <code className="font-semibold">{created.studentId}</code>{" "}
          <CopyButton text={created.studentId} />
        </p>
        <Button asChild>
          <Link href={`/students/${created.id}`}>View student</Link>
        </Button>
      </div>
    );
  }

  const err = (name: string) =>
    fieldErrors[name] ? <span className="text-xs text-destructive">{fieldErrors[name]}</span> : null;

  return (
    <form action={onSubmit} className="space-y-4">
      {error && (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
      )}

      <Fieldset title="Identity">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={fieldCls}>
            Student ID {err("studentId")}
            <Input
              name="studentId"
              defaultValue={initial?.studentId ?? ""}
              disabled={mode === "edit"}
              placeholder={mode === "create" ? "Auto-generated on save" : undefined}
              title={mode === "edit" ? "Immutable — Admins use the audited correction flow below." : undefined}
            />
            {mode === "edit" && <span className="text-xs font-normal text-muted-foreground">Immutable. Admins: use “Correct identifier”.</span>}
          </label>
          <label className={fieldCls}>
            LRN (12 digits) {err("lrn")}
            <Input
              name="lrn"
              required
              defaultValue={initial?.lrn ?? ""}
              disabled={mode === "edit"}
              inputMode="numeric"
              title={mode === "edit" ? "Immutable — Admins use the audited correction flow below." : undefined}
            />
            {mode === "edit" && <span className="text-xs font-normal text-muted-foreground">Immutable. Admins: use “Correct identifier”.</span>}
          </label>
          <label className={fieldCls}>First name {err("firstName")}<Input name="firstName" required defaultValue={initial?.firstName ?? ""} /></label>
          <label className={fieldCls}>Middle name<Input name="middleName" defaultValue={initial?.middleName ?? ""} /></label>
          <label className={fieldCls}>Last name {err("lastName")}<Input name="lastName" required defaultValue={initial?.lastName ?? ""} /></label>
          <label className={fieldCls}>Suffix<Input name="suffix" defaultValue={initial?.suffix ?? ""} placeholder="Jr., III…" /></label>
          <label className={fieldCls}>
            Gender {err("gender")}
            <select name="gender" className={selectCls} defaultValue={initial?.gender ?? "MALE"}>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
              <option value="OTHER">Other</option>
            </select>
          </label>
          <label className={fieldCls}>
            Date of birth {err("dateOfBirth")}
            <Input name="dateOfBirth" type="date" required defaultValue={initial ? initial.dateOfBirth.slice(0, 10) : ""} />
          </label>
        </div>
      </Fieldset>

      <Fieldset title="Contact">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={fieldCls}>Email {err("email")}<Input name="email" type="email" required defaultValue={initial?.email ?? ""} /></label>
          <label className={fieldCls}>Phone<Input name="phone" defaultValue={initial?.phone ?? ""} /></label>
          <label className={fieldCls}>Address<Input name="address" defaultValue={initial?.address ?? ""} /></label>
        </div>
      </Fieldset>

      <Fieldset title="Academic">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className={fieldCls}>Program {err("program")}<Input name="program" required defaultValue={initial?.program ?? ""} /></label>
          <label className={fieldCls}>Curriculum version {err("curriculumVersion")}<Input name="curriculumVersion" required defaultValue={initial?.curriculumVersion ?? ""} placeholder="2024" /></label>
          <label className={fieldCls}>
            Year level {err("yearLevel")}
            <select name="yearLevel" className={selectCls} defaultValue={initial?.yearLevel ?? 1}>
              {[1, 2, 3, 4, 5, 6].map((y) => <option key={y} value={y}>Year {y}</option>)}
            </select>
          </label>
        </div>
      </Fieldset>

      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>{busy ? "Saving…" : mode === "create" ? "Create student" : "Save changes"}</Button>
        {initial && (
          <Button asChild variant="outline">
            <Link href={`/students/${initial.id}`}>Cancel</Link>
          </Button>
        )}
      </div>

      {mode === "edit" && canCorrectIdentifier && (
        <div className="space-y-3 rounded-md border border-dashed p-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">Correct identifier (Admin only, audited)</p>
            <Button type="button" variant="outline" size="sm" onClick={() => setCorrectOpen((v) => !v)}>
              {correctOpen ? "Close" : "Open"}
            </Button>
          </div>
          {correctOpen && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={fieldCls}>New LRN<Input value={corrLrn} onChange={(e) => setCorrLrn(e.target.value)} inputMode="numeric" placeholder="Leave blank to keep" /></label>
              <label className={fieldCls}>New Student ID<Input value={corrStudentId} onChange={(e) => setCorrStudentId(e.target.value)} placeholder="Leave blank to keep" /></label>
              <label className={fieldCls}>Reason (mandatory, ≥ 8 chars)<Input value={corrReason} onChange={(e) => setCorrReason(e.target.value)} /></label>
              <div className="flex items-end gap-2">
                <Button type="button" onClick={onCorrect}>Apply correction</Button>
                {corrMsg && <span className="text-sm text-muted-foreground">{corrMsg}</span>}
              </div>
            </div>
          )}
        </div>
      )}
    </form>
  );
}

function CopyButton({ text }: { text: string }) {
  const [label, setLabel] = useState("Copy");
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setLabel("Copied");
        setTimeout(() => setLabel("Copy"), 1500);
      }}
    >
      {label}
    </Button>
  );
}
