"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  applyDiscount, applyScholarship, assessStudentTerm, createFeeStructure, cloneFeeStructure,
  updateGrantStatus, voidAssessment,
} from "@/lib/finance/actions";
import { recordPayment, voidPayment, createPaymentIntent } from "@/lib/finance/payments";
import { generateInstallments } from "@/lib/finance/installments";
import { generateReceipt, generateStatement } from "@/lib/finance/receipts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";

export function FeeStructureForm({ programs }: { programs: string[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function onSubmit(formData: FormData) {
    setBusy(true);
    setMsg(null);
    const res = await createFeeStructure({
      program: String(formData.get("program")),
      yearLevel: formData.get("yearLevel") ? Number(formData.get("yearLevel")) : undefined,
      academicYear: String(formData.get("academicYear")),
      tuitionPerUnit: Number(formData.get("tuitionPerUnit")),
      effectiveFrom: new Date(String(formData.get("effectiveFrom"))).toISOString(),
      feeItems: [
        { code: "MISC", name: "Miscellaneous Fee", amount: Number(formData.get("misc") || 0), category: "MISC" },
        { code: "LIB", name: "Library Fee", amount: Number(formData.get("lib") || 0), category: "LIBRARY" },
      ].filter((f) => f.amount > 0),
    });
    setBusy(false);
    setMsg(res.ok ? "Fee structure created." : res.error.message);
    if (res.ok) router.refresh();
  }
  return (
    <form action={onSubmit} className="grid gap-3 rounded-md border p-4 sm:grid-cols-3">
      <p className="font-semibold sm:col-span-3">Create fee structure</p>
      <label className="block space-y-1 text-sm">Program
        <select name="program" className={selectCls} defaultValue={programs[0] ?? ""}>
          {programs.map((p) => <option key={p}>{p}</option>)}
          <option value="*">* institution-wide</option>
        </select>
      </label>
      <label className="block space-y-1 text-sm">Year level (blank = all)<Input name="yearLevel" type="number" min={1} max={6} /></label>
      <label className="block space-y-1 text-sm">Academic year<Input name="academicYear" required placeholder="2026-2027" /></label>
      <label className="block space-y-1 text-sm">Tuition per unit (₱)<Input name="tuitionPerUnit" type="number" step="0.01" required /></label>
      <label className="block space-y-1 text-sm">Misc fee (₱)<Input name="misc" type="number" step="0.01" defaultValue={2000} /></label>
      <label className="block space-y-1 text-sm">Library fee (₱)<Input name="lib" type="number" step="0.01" defaultValue={500} /></label>
      <label className="block space-y-1 text-sm">Effective from<Input name="effectiveFrom" type="date" required /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-3">{msg}</p>}
      <div className="sm:col-span-3"><Button type="submit" disabled={busy}>{busy ? "Creating…" : "Create fee structure"}</Button></div>
    </form>
  );
}

export function CloneFeeStructure({ id }: { id: string }) {
  const router = useRouter();
  const [ay, setAy] = useState("");
  return (
    <span className="inline-flex items-center gap-1">
      <Input value={ay} onChange={(e) => setAy(e.target.value)} placeholder="2027-2028" className="w-32" aria-label="Clone to academic year" />
      <Button size="sm" variant="outline" onClick={async () => { const r = await cloneFeeStructure(id, ay); if (r.ok) { toast.success("Cloned"); router.refresh(); } else toast.error(r.error.message); }}>Clone</Button>
    </span>
  );
}

export function AssessButton({ studentId, termId }: { studentId: string; termId: string }) {
  const router = useRouter();
  return (
    <Button size="sm" onClick={async () => { const r = await assessStudentTerm(studentId, termId, true); if (r.ok) { toast.success("Assessment computed"); router.refresh(); } else toast.error(r.error.message); }}>
      Assess / recompute
    </Button>
  );
}

export function VoidAssessmentButton({ assessmentId }: { assessmentId: string }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  return (
    <span className="inline-flex items-center gap-1">
      <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Void reason" className="w-40" aria-label="Void reason" />
      <Button size="sm" variant="destructive" onClick={async () => { const r = await voidAssessment(assessmentId, reason); if (r.ok) { toast.success("Voided"); router.refresh(); } else toast.error(r.error.message); }}>Void</Button>
    </span>
  );
}

export function RecordPaymentForm({ studentId, assessmentId }: { studentId: string; assessmentId?: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function onSubmit(formData: FormData) {
    setBusy(true);
    setMsg(null);
    const res = await recordPayment({
      studentId,
      assessmentId: assessmentId || undefined,
      amount: Number(formData.get("amount")),
      method: String(formData.get("method")),
      referenceNumber: String(formData.get("referenceNumber")),
      notes: String(formData.get("notes") || "") || undefined,
    });
    setBusy(false);
    if (!res.ok) return setMsg(res.error.message);
    setMsg(res.data.overpayment ? "Recorded (overpayment flagged)." : "Payment recorded.");
    toast.success("Payment recorded");
    router.refresh();
  }
  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-4">
      <p className="font-semibold sm:col-span-4">Record payment</p>
      <label className="block space-y-1 text-sm">Amount (₱)<Input name="amount" type="number" step="0.01" min={0} required /></label>
      <label className="block space-y-1 text-sm">Method
        <select name="method" className={selectCls} defaultValue="CASH">
          <option>CASH</option><option>CHECK</option><option>BANK_TRANSFER</option><option>GCASH</option><option>MAYA</option><option>CREDIT_CARD</option><option>DEBIT_CARD</option><option>OTHER</option>
        </select>
      </label>
      <label className="block space-y-1 text-sm">Reference / OR no.<Input name="referenceNumber" required /></label>
      <label className="block space-y-1 text-sm">Notes<Input name="notes" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-4">{msg}</p>}
      <div className="sm:col-span-4"><Button type="submit" size="sm" disabled={busy}>{busy ? "Recording…" : "Record payment"}</Button></div>
    </form>
  );
}

export function VoidPaymentButton({ paymentId }: { paymentId: string }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  return (
    <span className="inline-flex items-center gap-1">
      <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Void reason" className="w-40" aria-label="Void reason" />
      <Button size="sm" variant="destructive" onClick={async () => { const r = await voidPayment(paymentId, reason); if (r.ok) { toast.success("Payment voided (reversal created)"); router.refresh(); } else toast.error(r.error.message); }}>Void</Button>
    </span>
  );
}

export function InstallmentForm({ assessmentId }: { assessmentId: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  async function onSubmit(formData: FormData) {
    const res = await generateInstallments(assessmentId, {
      kind: String(formData.get("kind")),
      count: formData.get("count") ? Number(formData.get("count")) : undefined,
      firstDueDate: new Date(String(formData.get("firstDueDate"))).toISOString(),
      intervalDays: Number(formData.get("intervalDays") || 30),
      force: formData.get("force") === "on",
    });
    setMsg(res.ok ? "Installments generated." : res.error.message);
    if (res.ok) router.refresh();
  }
  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-5">
      <p className="font-semibold sm:col-span-5">Installment plan</p>
      <label className="block space-y-1 text-sm">Plan
        <select name="kind" className={selectCls} defaultValue="SEMESTRAL"><option>FULL</option><option>SEMESTRAL</option><option>QUARTERLY</option><option>MONTHLY</option></select>
      </label>
      <label className="block space-y-1 text-sm">Count (MONTHLY)<Input name="count" type="number" min={1} max={12} /></label>
      <label className="block space-y-1 text-sm">First due<Input name="firstDueDate" type="date" required /></label>
      <label className="block space-y-1 text-sm">Interval days<Input name="intervalDays" type="number" min={1} defaultValue={30} /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="force" /> Force regenerate</label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-5">{msg}</p>}
      <div className="sm:col-span-5"><Button type="submit" size="sm">Generate installments</Button></div>
    </form>
  );
}

export function GrantTransitionButtons({ grantId, status }: { grantId: string; status: string }) {
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [ref, setRef] = useState("");
  const [reportUrl, setReportUrl] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(next: string) {
    setBusy(true);
    setMsg(null);
    const res = await updateGrantStatus(grantId, {
      status: next,
      disbursedAmount: amount ? Number(amount) : undefined,
      disbursementRef: ref || undefined,
      liquidationReportUrl: reportUrl || undefined,
    });
    setBusy(false);
    setMsg(res.ok ? "Grant updated." : res.error.message);
    if (res.ok) router.refresh();
  }

  const next: Record<string, string> = { APPLIED: "UNDER_REVIEW", UNDER_REVIEW: "APPROVED", APPROVED: "DISBURSED", DISBURSED: "LIQUIDATED" };
  const target = next[status];
  if (!target) return <span className="text-xs text-muted-foreground">{status}</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {target === "DISBURSED" && (
        <>
          <Input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Disbursed ₱" className="w-28" aria-label="Disbursed amount" />
          <Input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Disbursement ref" className="w-40" aria-label="Disbursement reference" />
        </>
      )}
      {target === "LIQUIDATED" && (
        <Input value={reportUrl} onChange={(e) => setReportUrl(e.target.value)} placeholder="Liquidation report URL" className="w-52" aria-label="Liquidation report URL" />
      )}
      <Button size="sm" disabled={busy} onClick={() => act(target)}>Move to {target.replace(/_/g, " ")}</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function ApplyDiscountForm({ students, discounts, terms }: { students: { id: string; label: string }[]; discounts: { id: string; code: string; name: string }[]; terms: { id: string; code: string }[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  async function onSubmit(formData: FormData) {
    const res = await applyDiscount(String(formData.get("studentId")), String(formData.get("discountId")), String(formData.get("termId") || "") || undefined, String(formData.get("verifiedDoc") || "") || undefined);
    setMsg(res.ok ? `Discount ${res.data.status.toLowerCase()}.` : res.error.message);
    if (res.ok) router.refresh();
  }
  return (
    <form action={onSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-4">
      <p className="font-semibold sm:col-span-4">Apply discount</p>
      <label className="block space-y-1 text-sm">Student<select name="studentId" required className={selectCls} defaultValue="">{students.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Discount<select name="discountId" required className={selectCls} defaultValue="">{discounts.map((d) => <option key={d.id} value={d.id}>{d.code} — {d.name}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Term<select name="termId" className={selectCls} defaultValue=""><option value="">All terms</option>{terms.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Verified doc URL<Input name="verifiedDoc" /></label>
      {msg && <p className="text-sm text-muted-foreground sm:col-span-4">{msg}</p>}
      <div className="sm:col-span-4"><Button type="submit" size="sm">Apply discount</Button></div>
    </form>
  );
}

export function PayNowButton({ assessmentId, amount }: { assessmentId: string; amount: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const res = await createPaymentIntent(assessmentId, amount, "ONLINE_GATEWAY");
        setBusy(false);
        if (!res.ok) return toast.error(res.error.message);
        if (res.data.redirectUrl) window.location.href = res.data.redirectUrl;
        else router.push(`/pay/${assessmentId}?intent=created`);
      }}
    >
      {busy ? "Creating…" : "Pay now"}
    </Button>
  );
}

export function ReceiptButtons({ paymentId, assessmentId }: { paymentId?: string; assessmentId?: string }) {
  const [busy, setBusy] = useState(false);
  async function go(kind: "receipt" | "statement") {
    setBusy(true);
    const res = kind === "receipt" && paymentId ? await generateReceipt(paymentId) : assessmentId ? await generateStatement(assessmentId) : null;
    setBusy(false);
    if (!res?.ok) return toast.error(res?.error.message ?? "Failed.");
    window.open(res.data.receiptBlobUrl, "_blank");
  }
  return (
    <span className="inline-flex gap-1">
      {paymentId && <Button size="sm" variant="outline" disabled={busy} onClick={() => go("receipt")}>Receipt PDF</Button>}
      {assessmentId && <Button size="sm" variant="outline" disabled={busy} onClick={() => go("statement")}>Statement PDF</Button>}
    </span>
  );
}
