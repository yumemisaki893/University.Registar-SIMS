"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createIdentityProvider, updateIdentityProvider, testIdentityProvider, createScimConfiguration, rotateScimToken } from "@/lib/identity/actions";
import { registerDevice, requestDeviceTrustChallenge, confirmDeviceTrust, revokeDevice } from "@/lib/security/devices";
import { verifyStepUpChallenge } from "@/lib/security/step-up-actions";
import { createFederationPartner, createTransferAgreement, verifyLrnAction } from "@/lib/federation/actions";
import { createHardwareDevice, submitHardwareJob } from "@/lib/hardware/actions";
import { createSiemConfiguration, flushSiemQueue } from "@/lib/siem/actions";
import { prepareSubmission, submitToChed, reconcileSubmission, recordManualSubmission } from "@/lib/ched/submit";
import { createSignaturePolicy, initiateMultiSigRequest, contributeSignature } from "@/lib/signatures/multi";
import { updateComplianceControl, createComplianceAssessment, generateControlEvidence, linkSystemEvidence } from "@/lib/compliance/actions";
import { openIncident, updateIncidentStatus, markReportable, closeIncident } from "@/lib/security/incidents";
import { registerDomain, registerDataset, requestDataAccess, decideDataAccess, buildCubeAction, exportDatasetAction } from "@/lib/warehouse/catalog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

const selectCls = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm";
type Res = { ok: boolean; error?: { message: string } };

export function useEntRun() {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  async function run<T extends Res>(label: string, fn: () => Promise<T>): Promise<T | null> {
    const res = await fn();
    setMsg(res.ok ? `${label} done.` : res.error?.message ?? "Failed.");
    if (res.ok) { toast.success(label); router.refresh(); }
    else toast.error(res.error?.message ?? "Failed");
    return res;
  }
  return { msg, setMsg, run, router };
}

const gridForm = "grid gap-2 rounded-md border p-3 sm:grid-cols-3";
const num = (fd: FormData, k: string) => { const v = fd.get(k); return v === null || v === "" ? undefined : Number(v); };
const str = (fd: FormData, k: string) => { const v = String(fd.get(k) ?? "").trim(); return v || undefined; };

export function IdentityProviderForm() {
  const { run, msg } = useEntRun();
  const [protocol, setProtocol] = useState("OIDC");
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Identity provider created", () => createIdentityProvider({
        code: String(fd.get("code")), name: String(fd.get("name")),
        protocol: String(fd.get("protocol")), kind: String(fd.get("kind") || "INTERNAL_EXTERNAL"),
        issuerUrl: str(fd, "issuerUrl"), clientId: str(fd, "clientId"), clientSecret: str(fd, "clientSecret"),
        samlEntityId: str(fd, "samlEntityId"), samlSsoUrl: str(fd, "samlSsoUrl"), samlCertificatePem: str(fd, "samlCertificatePem"),
        jitProvisioningEnabled: fd.get("jit") === "on",
        jitDefaultRole: str(fd, "jitDefaultRole"),
        allowedEmailDomainsJson: String(fd.get("domains") || "").split(",").map((s) => s.trim()).filter(Boolean),
        attributeMappingJson: { email: "email", firstName: "given_name", lastName: "family_name", name: "name" },
      }));
    }}>
      <p className="font-semibold sm:col-span-3">New identity provider</p>
      <label className="block space-y-1 text-sm">Code<Input name="code" required placeholder="GOOGLE-WORKSPACE" /></label>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Protocol<select name="protocol" className={selectCls} value={protocol} onChange={(e) => setProtocol(e.target.value)}><option>OIDC</option><option>SAML2</option></select></label>
      <label className="block space-y-1 text-sm">Kind<select name="kind" className={selectCls}><option>INTERNAL_EXTERNAL</option><option>NATIONAL_PARTNER</option><option>CAMPUS_PARTNER</option></select></label>
      {protocol === "OIDC" ? (
        <>
          <label className="block space-y-1 text-sm">Issuer URL<Input name="issuerUrl" type="url" placeholder="https://accounts.google.com" /></label>
          <label className="block space-y-1 text-sm">Client ID<Input name="clientId" /></label>
          <label className="block space-y-1 text-sm">Client secret<Input name="clientSecret" type="password" /></label>
        </>
      ) : (
        <>
          <label className="block space-y-1 text-sm">SAML entity ID<Input name="samlEntityId" /></label>
          <label className="block space-y-1 text-sm">SSO URL<Input name="samlSsoUrl" type="url" /></label>
          <label className="block space-y-1 text-sm">IdP certificate (PEM)<textarea name="samlCertificatePem" rows={3} className={selectCls} /></label>
        </>
      )}
      <label className="block space-y-1 text-sm">Allowed email domains (comma-separated)<Input name="domains" placeholder="ua.edu.ph" /></label>
      <label className="block space-y-1 text-sm">JIT default role<Input name="jitDefaultRole" placeholder="STUDENT" /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="jit" defaultChecked /> JIT provisioning enabled</label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create provider</Button></div>
    </form>
  );
}

export function TestProviderButton({ id }: { id: string }) {
  const { run, msg } = useEntRun();
  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" variant="outline" onClick={async () => {
        const r = await run("Provider test", () => testIdentityProvider(id));
        if (r?.ok) setMsg2(String((r.data as { detail?: string }).detail ?? ""));
      }}>Test connection</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
function setMsg2(_v: string) { /* detail shown via run label */ }

export function ScimConfigForm() {
  const { run, msg, setMsg } = useEntRun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      const res = await run("SCIM configuration created", async () => {
        const r = await createScimConfiguration({
          providerName: String(fd.get("providerName")), basePath: String(fd.get("basePath")),
          defaultRole: str(fd, "defaultRole"),
        });
        if (r.ok && "bearerToken" in r.data) setMsg(`Secret bearer token (shown once — store it in the HRIS): ${r.data.bearerToken}`);
        return r;
      });
      void res;
    }}>
      <label className="block space-y-1 text-sm">Provider name<Input name="providerName" required placeholder="Workday" /></label>
      <label className="block space-y-1 text-sm">Base path<Input name="basePath" required placeholder="hris-main" /></label>
      <label className="block space-y-1 text-sm">Default role<Input name="defaultRole" placeholder="STUDENT" /></label>
      <Button type="submit" size="sm">Create SCIM config</Button>
      {msg && <span className="w-full break-all text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function RotateScimButton({ configurationId }: { configurationId: string }) {
  const { run, msg, setMsg } = useEntRun();
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" onClick={async () => {
        await run("SCIM token rotated", async () => {
          const r = await rotateScimToken(configurationId);
          if (r.ok) setMsg(`New bearer token (shown once): ${r.data.bearerToken}`);
          return r;
        });
      }}>Rotate bearer token</Button>
      {msg && <span className="break-all text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export async function computeFingerprint(): Promise<string> {
  const raw = `${navigator.userAgent}|${(navigator as unknown as { platform?: string }).platform ?? ""}|${screen.width}x${screen.height}|${Intl.DateTimeFormat().resolvedOptions().timeZone}`;
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function DeviceAutoRegister() {
  const { msg } = useEntRun();
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const fp = await computeFingerprint();
        document.cookie = `device-fp=${fp}; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
        if (!cancelled) await registerDevice({ fingerprint: fp, platform: (navigator as unknown as { platform?: string }).platform ?? undefined, browser: navigator.userAgent.slice(0, 60) });
      } catch { /* best-effort */ }
    })();
    return () => { cancelled = true; };
  }, []);
  return msg ? <span className="text-xs text-muted-foreground">{msg}</span> : null;
}

export function TrustDeviceButtons({ deviceId }: { deviceId: string }) {
  const { run, msg, setMsg } = useEntRun();
  const [challengeId, setChallengeId] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {!challengeId ? (
        <Button size="sm" onClick={async () => {
          const r = await run("Verification code sent", () => requestDeviceTrustChallenge(deviceId));
          if (r?.ok && "challengeId" in r.data) setChallengeId(r.data.challengeId);
        }}>Trust this device</Button>
      ) : (
        <form className="flex items-center gap-2" action={async (fd) => {
          await run("Device trusted", () => confirmDeviceTrust(deviceId, challengeId, String(fd.get("code"))));
        }}>
          <Input name="code" placeholder="6-digit code" required className="w-36" />
          <Button type="submit" size="sm">Verify & trust</Button>
          <button type="button" className="text-xs underline" onClick={() => setMsg("Check your in-app notifications/email for the code.")}>Code sent?</button>
        </form>
      )}
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function RevokeDeviceButton({ deviceId }: { deviceId: string }) {
  const { run } = useEntRun();
  return <Button size="sm" variant="outline" onClick={async () => { const r = window.prompt("Revocation reason"); if (r) await run("Device revoked (all sessions signed out)", () => revokeDevice(deviceId, r)); }}>Revoke</Button>;
}

export function StepUpForm({ challengeId }: { challengeId: string }) {
  const { run, msg } = useEntRun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Step-up verified", () => verifyStepUpChallenge(challengeId, String(fd.get("code"))));
    }}>
      <p className="font-semibold sm:col-span-3">Verify it&apos;s you</p>
      <p className="text-sm text-muted-foreground sm:col-span-3">Enter the 6-digit code sent to your notifications/email. Valid for 5 minutes; verification lasts 30 minutes.</p>
      <label className="block space-y-1 text-sm">Code<Input name="code" required inputMode="numeric" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Verify</Button></div>
    </form>
  );
}

export function FederationPartnerForm({ campuses }: { campuses: Array<{ id: string; code: string }> }) {
  const { run, msg } = useEntRun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Federation partner created", () => createFederationPartner({
        code: String(fd.get("code")), name: String(fd.get("name")), kind: String(fd.get("kind")),
        institutionName: String(fd.get("institutionName")), campusId: str(fd, "campusId"),
        trustLevel: String(fd.get("trustLevel") || "EXTERNAL"), verificationUrl: str(fd, "verificationUrl"),
        oauthClientId: str(fd, "oauthClientId"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">New federation partner</p>
      <label className="block space-y-1 text-sm">Code<Input name="code" required /></label>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Institution<Input name="institutionName" required /></label>
      <label className="block space-y-1 text-sm">Kind<select name="kind" className={selectCls}>{["INTERNAL_CAMPUS", "PARTNER_HEI", "DEPED", "CHED", "PRC", "LGU", "DBM", "OTHER_GOVERNMENT"].map((k) => <option key={k}>{k}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Trust level<select name="trustLevel" className={selectCls}>{["INTERNAL", "HIGH", "STANDARD", "EXTERNAL", "LOW"].map((k) => <option key={k}>{k}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Campus<select name="campusId" className={selectCls} defaultValue=""><option value="">—</option>{campuses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Verification URL (JWKS/DID)<Input name="verificationUrl" type="url" /></label>
      <label className="block space-y-1 text-sm">OAuth client ID we issue them<Input name="oauthClientId" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create partner</Button></div>
    </form>
  );
}

export function TransferAgreementForm({ partners }: { partners: Array<{ id: string; code: string }> }) {
  const { run, msg } = useEntRun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Transfer agreement created", () => createTransferAgreement({
        partnerId: String(fd.get("partnerId")), programCode: String(fd.get("programCode")), partnerProgramCode: String(fd.get("partnerProgramCode")),
        creditEquivalencyJson: String(fd.get("equivalency") || "").split("\n").filter(Boolean).map((line) => {
          const [ourSubjectCode, partnerSubjectCode, ourUnits, partnerUnits, minGrade] = line.split("|").map((s) => s.trim());
          return { ourSubjectCode, partnerSubjectCode, ourUnits: Number(ourUnits || 0), partnerUnits: Number(partnerUnits || 0), minGrade };
        }),
        effectiveFrom: String(fd.get("effectiveFrom")), effectiveUntil: str(fd, "effectiveUntil"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Transfer agreement</p>
      <label className="block space-y-1 text-sm">Partner<select name="partnerId" className={selectCls} required>{partners.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Our program code<Input name="programCode" required placeholder="BS-COMPUTER-SCIENCE" /></label>
      <label className="block space-y-1 text-sm">Partner program code<Input name="partnerProgramCode" required /></label>
      <label className="block space-y-1 text-sm">Effective from<Input name="effectiveFrom" type="date" required /></label>
      <label className="block space-y-1 text-sm">Effective until<Input name="effectiveUntil" type="date" /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Equivalency rows: OurSubject | PartnerSubject | OurUnits | PartnerUnits | MinGrade (one per line)<textarea name="equivalency" required rows={3} className={selectCls} placeholder={"CS101 | CS101 | 3 | 3 | 2.5"} /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create agreement</Button></div>
    </form>
  );
}

export function VerifyLrnForm() {
  const { run, msg } = useEntRun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("LRN verification attempted", async () => {
        const r = await verifyLrnAction(String(fd.get("lrn")));
        return r;
      });
    }}>
      <label className="block space-y-1 text-sm">LRN<Input name="lrn" required maxLength={12} /></label>
      <Button type="submit" size="sm" variant="outline">Verify with DepEd</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function HardwareDeviceForm({ campuses }: { campuses: Array<{ id: string; code: string }> }) {
  const { run, msg } = useEntRun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Hardware device registered", () => createHardwareDevice({
        code: String(fd.get("code")), name: String(fd.get("name")), deviceType: String(fd.get("deviceType")),
        campusId: String(fd.get("campusId")), manufacturer: str(fd, "manufacturer"), model: str(fd, "model"),
        serialNumber: str(fd, "serialNumber"), ipAddress: str(fd, "ipAddress"),
        apiEndpointUrl: str(fd, "apiEndpointUrl"), apiKey: str(fd, "apiKey"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Register hardware device</p>
      <label className="block space-y-1 text-sm">Code<Input name="code" required placeholder="PRINTER-REG-01" /></label>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Type<select name="deviceType" className={selectCls}>{["ID_CARD_PRINTER", "BIOMETRIC_SCANNER", "RFID_READER", "BARCODE_SCANNER", "ATTENDANCE_TERMINAL", "KIOSK", "PAYMENT_TERMINAL", "DOCUMENT_SCANNER", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Campus<select name="campusId" className={selectCls} required>{campuses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Manufacturer<Input name="manufacturer" /></label>
      <label className="block space-y-1 text-sm">Model<Input name="model" /></label>
      <label className="block space-y-1 text-sm">Serial<Input name="serialNumber" /></label>
      <label className="block space-y-1 text-sm">API endpoint<Input name="apiEndpointUrl" type="url" placeholder="https://device.local/driver" /></label>
      <label className="block space-y-1 text-sm">API key<Input name="apiKey" type="password" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Register device</Button></div>
    </form>
  );
}

export function HardwareJobForm({ deviceId }: { deviceId: string }) {
  const { run, msg } = useEntRun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Hardware job submitted", () => submitHardwareJob(deviceId, {
        jobType: String(fd.get("jobType")),
        payload: JSON.parse(String(fd.get("payload") || "{}")),
      }));
    }}>
      <label className="block space-y-1 text-sm">Job type<Input name="jobType" required placeholder="print.id_card" /></label>
      <label className="block space-y-1 text-sm">Payload JSON<Input name="payload" defaultValue="{}" /></label>
      <Button type="submit" size="sm" variant="outline">Send test job</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function SiemConfigForm() {
  const { run, msg } = useEntRun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("SIEM configuration created", () => createSiemConfiguration({
        code: String(fd.get("code")), name: String(fd.get("name")), protocol: String(fd.get("protocol")),
        endpointUrl: String(fd.get("endpointUrl")), apiKey: str(fd, "apiKey"), format: String(fd.get("format") || "JSON"),
        includeCategoriesJson: String(fd.get("categories") || "").split(",").map((s) => s.trim()).filter(Boolean),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">New SIEM configuration</p>
      <label className="block space-y-1 text-sm">Code<Input name="code" required placeholder="SPLUNK" /></label>
      <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
      <label className="block space-y-1 text-sm">Protocol<select name="protocol" className={selectCls}>{["WEBHOOK", "SPLUNK_HEC", "SENTINEL_LOG_ANALYTICS", "ELASTIC_BULK", "SYSLOG_TCP", "SYSLOG_TLS"].map((p) => <option key={p}>{p}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Endpoint URL<Input name="endpointUrl" type="url" required /></label>
      <label className="block space-y-1 text-sm">API key<Input name="apiKey" type="password" /></label>
      <label className="block space-y-1 text-sm">Format<select name="format" className={selectCls}><option>JSON</option><option>CEF</option><option>SYSLOG</option></select></label>
      <label className="block space-y-1 text-sm">Categories (comma list)<Input name="categories" placeholder="audit, read, footprint, auth, security" /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create SIEM config</Button></div>
    </form>
  );
}

export function SiemFlushButton() {
  const { run, msg } = useEntRun();
  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" variant="outline" onClick={() => void run("SIEM queue flushed", () => flushSiemQueue())}>Flush queue now</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function ChedPrepareForm({ terms, campuses }: { terms: Array<{ id: string; code: string }>; campuses: Array<{ id: string; code: string }> }) {
  const { run, msg } = useEntRun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("CHED submission prepared", () => prepareSubmission({
        submissionType: String(fd.get("submissionType")), academicYear: String(fd.get("academicYear")),
        semester: str(fd, "semester"), termId: str(fd, "termId"), campusId: str(fd, "campusId"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Prepare CHED submission (signed payload)</p>
      <label className="block space-y-1 text-sm">Type<select name="submissionType" className={selectCls}>{["HEMIS_ENROLLMENT", "HEMIS_GRADUATES", "HEMIS_PROGRAMS", "HEIDA_FACULTY", "HEIDA_FACILITIES", "COPC_ANNUAL_REPORT", "GRADUATE_TRACER", "CHED_RESEARCH_REPORT", "CHED_EXTENSION_REPORT", "OTHER"].map((t) => <option key={t}>{t}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Academic year<Input name="academicYear" required placeholder="2026-2027" /></label>
      <label className="block space-y-1 text-sm">Semester<select name="semester" className={selectCls} defaultValue=""><option value="">—</option><option>FIRST</option><option>SECOND</option><option>SUMMER</option></select></label>
      <label className="block space-y-1 text-sm">Term<select name="termId" className={selectCls} defaultValue=""><option value="">—</option>{terms.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Campus<select name="campusId" className={selectCls} defaultValue=""><option value="">— all —</option>{campuses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Prepare submission</Button></div>
    </form>
  );
}

export function ChedSubmissionActions({ id, status }: { id: string; status: string }) {
  const { run, msg } = useEntRun();
  return (
    <span className="inline-flex flex-wrap gap-1">
      {(status === "QUEUED" || status === "FAILED") && <Button size="sm" onClick={() => void run("Submitted to CHED", () => submitToChed(id))}>Submit</Button>}
      {status === "MANUAL_OVERRIDE" && <Button size="sm" variant="outline" onClick={async () => { const r = window.prompt("CHED reference number from manual upload"); if (r) await run("Manual submission recorded", () => recordManualSubmission(id, r)); }}>Record manual submission</Button>}
      {(status === "ACCEPTED" || status === "ACKNOWLEDGED") && <Button size="sm" variant="outline" onClick={() => void run("Reconciled", () => reconcileSubmission(id))}>Reconcile</Button>}
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function SignaturePolicyForm() {
  const { run, msg } = useEntRun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Signature policy created", () => createSignaturePolicy({
        documentKind: String(fd.get("documentKind")), requiredSigners: Number(fd.get("requiredSigners")),
        totalSignerSlots: Number(fd.get("totalSignerSlots")),
        eligibleSignerRolesJson: String(fd.get("roles") || "").split(",").map((s) => s.trim()).filter(Boolean),
        requireDistinctDepartments: fd.get("distinctDepts") === "on",
        requireDistinctCampuses: fd.get("distinctCampuses") === "on",
        isActive: fd.get("isActive") === "on",
      }));
    }}>
      <p className="font-semibold sm:col-span-3">New signature policy (ADMIN)</p>
      <label className="block space-y-1 text-sm">Document kind<select name="documentKind" className={selectCls}>{["DIPLOMA", "TRANSCRIPT_OF_RECORDS", "CERTIFICATE_OF_COMPLETION"].map((k) => <option key={k}>{k}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Required signers<Input name="requiredSigners" type="number" min={2} defaultValue={3} required /></label>
      <label className="block space-y-1 text-sm">Total slots<Input name="totalSignerSlots" type="number" min={2} defaultValue={5} required /></label>
      <label className="block space-y-1 text-sm">Eligible roles (comma list)<Input name="roles" defaultValue="REGISTRAR, REGISTRAR_DIRECTOR, ADMIN" /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="distinctDepts" defaultChecked /> Distinct departments</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="distinctCampuses" /> Distinct campuses</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isActive" /> Active now</label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Create policy</Button></div>
    </form>
  );
}

export function MultiSigInitiateForm({ documents }: { documents: Array<{ id: string; label: string; kind: string }> }) {
  const { run, msg } = useEntRun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      const doc = documents.find((d) => d.id === String(fd.get("documentId")));
      await run("Multi-signature requested", () => initiateMultiSigRequest(String(fd.get("documentId")), doc?.kind ?? String(fd.get("documentKind"))));
    }}>
      <label className="block space-y-1 text-sm">Document<select name="documentId" className={selectCls} required>{documents.map((d) => <option key={d.id} value={d.id}>{d.label} ({d.kind})</option>)}</select></label>
      <Button type="submit" size="sm">Initiate threshold signing</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function ContributeSignatureButton({ requestId, digest }: { requestId: string; digest: string }) {
  const { run, msg } = useEntRun();
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button size="sm" onClick={() => void run("Signature contributed", () => contributeSignature(requestId, digest))}>Sign with current digest</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function ComplianceControlForm({ controlId, status, notes }: { controlId: string; status: string; notes?: string | null }) {
  const { run, msg } = useEntRun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Control updated", () => updateComplianceControl(controlId, {
        implementationStatus: String(fd.get("status")),
        notes: str(fd, "notes"),
        evidenceBlobUrlsJson: String(fd.get("evidence") || "").split("\n").filter(Boolean) as unknown as string[],
      }));
    }}>
      <label className="block space-y-1 text-sm">Status<select name="status" className={selectCls} defaultValue={status}>{["NOT_STARTED", "IN_PROGRESS", "IMPLEMENTED", "VERIFIED", "NOT_APPLICABLE"].map((s) => <option key={s}>{s}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Evidence URLs (one per line)<Input name="evidence" /></label>
      <label className="block space-y-1 text-sm">Notes<Input name="notes" defaultValue={notes ?? ""} /></label>
      <Button type="submit" size="sm" variant="outline">Update control</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function EvidencePackButton({ controlId }: { controlId: string }) {
  const { run, msg } = useEntRun();
  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" variant="outline" onClick={() => void run("Evidence pack generated", () => generateControlEvidence(controlId))}>Generate evidence pack (PDF)</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function LinkEvidenceForm({ controlId }: { controlId: string }) {
  const { run, msg } = useEntRun();
  return (
    <form className="flex flex-wrap items-end gap-2" action={async (fd) => {
      await run("Evidence link created", () => linkSystemEvidence(controlId, {
        artifactType: String(fd.get("artifactType")), artifactRef: String(fd.get("artifactRef")), description: str(fd, "description"),
      }));
    }}>
      <label className="block space-y-1 text-sm">Artifact type<Input name="artifactType" required placeholder="AuditLog" /></label>
      <label className="block space-y-1 text-sm">Artifact ref<Input name="artifactRef" required placeholder="lib/audit/writeAudit" /></label>
      <label className="block space-y-1 text-sm">Description<Input name="description" /></label>
      <Button type="submit" size="sm" variant="outline">Link artifact</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </form>
  );
}

export function AssessmentForm() {
  const { run, msg } = useEntRun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Assessment recorded", () => createComplianceAssessment({
        frameworkCode: String(fd.get("frameworkCode")), assessorName: String(fd.get("assessorName")),
        overallScore: num(fd, "overallScore"),
        findingsJson: String(fd.get("findings") || "").split("\n").filter(Boolean),
        nextAssessmentDueAt: str(fd, "nextDue"),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Record assessment</p>
      <label className="block space-y-1 text-sm">Framework<select name="frameworkCode" className={selectCls}><option>ISO27001:2022</option><option>SOC2:2017</option></select></label>
      <label className="block space-y-1 text-sm">Assessor<Input name="assessorName" required /></label>
      <label className="block space-y-1 text-sm">Overall score (0–100)<Input name="overallScore" type="number" min={0} max={100} /></label>
      <label className="block space-y-1 text-sm">Next due<Input name="nextDue" type="date" /></label>
      <label className="block space-y-1 text-sm sm:col-span-2">Findings (one per line)<textarea name="findings" rows={3} className={selectCls} /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Record assessment</Button></div>
    </form>
  );
}

export function IncidentForms({ id }: { id?: string }) {
  const { run, msg } = useEntRun();
  if (!id) {
    return (
      <form className={gridForm} action={async (fd) => {
        await run("Incident opened", () => openIncident({
          category: String(fd.get("category")), severity: String(fd.get("severity")),
          description: String(fd.get("description")),
          affectedUserCount: num(fd, "affectedUserCount"),
          dataCategoryAffectedJson: String(fd.get("dataCategories") || "").split(",").map((s) => s.trim()).filter(Boolean),
          reportableToNpc: fd.get("reportable") === "on",
          npcNotifiedAt: str(fd, "npcNotifiedAt"),
        }));
      }}>
        <p className="font-semibold sm:col-span-3">Open incident</p>
        <label className="block space-y-1 text-sm">Category<select name="category" className={selectCls}>{["DATA_BREACH", "UNAUTHORIZED_ACCESS", "DOS_ATTACK", "MALWARE", "INSIDER_THREAT", "PHISHING", "CREDENTIAL_STUFFING", "ACCOUNT_COMPROMISE", "PHYSICAL_SECURITY", "SYSTEM_OUTAGE", "OTHER"].map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="block space-y-1 text-sm">Severity<select name="severity" className={selectCls}>{["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="block space-y-1 text-sm">Affected users<Input name="affectedUserCount" type="number" min={0} /></label>
        <label className="block space-y-1 text-sm">Data categories (comma list)<Input name="dataCategories" placeholder="PII, FINANCIAL" /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="reportable" /> Reportable to NPC</label>
        <label className="block space-y-1 text-sm">NPC notified at<Input name="npcNotifiedAt" type="datetime-local" /></label>
        <label className="block space-y-1 text-sm sm:col-span-3">Description<textarea name="description" required rows={3} className={selectCls} /></label>
        {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
        <div className="sm:col-span-3"><Button type="submit" size="sm">Open incident</Button></div>
      </form>
    );
  }
  return (
    <span className="inline-flex flex-col gap-2">
      <span className="flex flex-wrap gap-1">
        {["CONTAINED", "ERADICATED", "RECOVERED"].map((s) => (
          <Button key={s} size="sm" variant="outline" onClick={() => void run(`Status → ${s}`, () => updateIncidentStatus(id, s))}>{s}</Button>
        ))}
        <Button size="sm" variant="outline" onClick={async () => { const n = window.prompt("NPC reference number"); const d = window.prompt("NPC notified at (ISO date)"); if (n && d) await run("NPC notification recorded", () => markReportable(id, { npcReferenceNumber: n, npcNotifiedAt: d })); }}>Record NPC notification</Button>
        <Button size="sm" onClick={async () => { const p = window.prompt("Post-mortem summary (min 20 chars)"); if (p) await run("Incident closed", () => closeIncident(id, p)); }}>Close incident</Button>
      </span>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function DataAccessRequestForm({ datasets }: { datasets: Array<{ code: string }> }) {
  const { run, msg } = useEntRun();
  return (
    <form className={gridForm} action={async (fd) => {
      await run("Access request submitted", () => requestDataAccess({
        datasetCode: String(fd.get("datasetCode")), reason: String(fd.get("reason")), intendedUse: String(fd.get("intendedUse")),
      }));
    }}>
      <p className="font-semibold sm:col-span-3">Request dataset access (PII/PHI require steward approval)</p>
      <label className="block space-y-1 text-sm">Dataset<select name="datasetCode" className={selectCls} required>{datasets.map((d) => <option key={d.code}>{d.code}</option>)}</select></label>
      <label className="block space-y-1 text-sm">Reason<Input name="reason" required /></label>
      <label className="block space-y-1 text-sm">Intended use<Input name="intendedUse" required /></label>
      {msg && <span className="text-xs text-muted-foreground sm:col-span-3">{msg}</span>}
      <div className="sm:col-span-3"><Button type="submit" size="sm">Request access</Button></div>
    </form>
  );
}

export function DecideAccessButtons({ requestId }: { requestId: string }) {
  const { run } = useEntRun();
  return (
    <span className="inline-flex gap-1">
      <Button size="sm" onClick={() => void run("Access granted (7 days)", () => decideDataAccess(requestId, "APPROVED", 7))}>Approve 7d</Button>
      <Button size="sm" variant="outline" onClick={() => void run("Access denied", () => decideDataAccess(requestId, "REJECTED"))}>Deny</Button>
    </span>
  );
}

export function CubeBuildButton({ code }: { code: string }) {
  const { run, msg } = useEntRun();
  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" variant="outline" onClick={() => void run("Cube built", () => buildCubeAction(code))}>Build cube</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function DatasetExportButton({ datasetCode }: { datasetCode: string }) {
  const { run, msg } = useEntRun();
  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" variant="outline" onClick={async () => {
        await run("Export generated (audited)", async () => {
          const r = await exportDatasetAction(datasetCode, "CSV");
          if (r.ok) {
            const blob = new Blob([r.data.content], { type: "text/csv" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `${datasetCode}.csv`;
            a.click();
            URL.revokeObjectURL(url);
          }
          return r;
        });
      }}>Export CSV</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
