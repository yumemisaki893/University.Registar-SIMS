import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { Badge } from "@/components/ui/badge";
import { DeviceAutoRegister, RevokeDeviceButton, TrustDeviceButtons } from "@/components/enterprise/forms";
import { listMyDevices } from "@/lib/security/devices";

async function AccountDevicesPageContent() {
  await requireRole("ICT_ADMIN", "ICT_SENIOR", "REGISTRAR_DIRECTOR", "ADMIN", "REGISTRAR", "DEPARTMENT_ADMIN", "DEPARTMENT_HEAD", "DEPARTMENT_REGISTRAR", "FACULTY", "STUDENT", "OBSERVER", "FINANCE", "DEAN", "COUNSELOR");
  const devices = await listMyDevices().catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">My Devices</h1>
      <DeviceAutoRegister />
      <p className="text-sm text-muted-foreground">This browser was registered on page load. New devices start untrusted; trust one with an emailed/in-app verification code. Revoking a device signs you out everywhere (JWT sessions are not device-scoped).</p>
      <div className="space-y-2">
        {devices.map((d) => {
          const dev = d as { id: string; deviceName: string | null; platform: string | null; browser: string | null; isTrusted: boolean; lastSeenAt: string | null; createdAt: string };
          return (
            <div key={dev.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
              <span className="font-medium">{dev.deviceName ?? dev.platform ?? "Device"}</span>
              <Badge variant={dev.isTrusted ? "default" : "secondary"}>{dev.isTrusted ? "TRUSTED" : "UNTRUSTED"}</Badge>
              <span className="text-muted-foreground">{dev.platform ?? ""} {dev.browser ?? ""} · last seen {dev.lastSeenAt ? String(dev.lastSeenAt).slice(0, 16).replace("T", " ") : "—"}</span>
              {!dev.isTrusted && <TrustDeviceButtons deviceId={dev.id} />}
              <RevokeDeviceButton deviceId={dev.id} />
            </div>
          );
        })}
        {devices.length === 0 && <p className="text-sm text-muted-foreground">No devices registered yet — this browser registers on load.</p>}
      </div>
    </section>
  );
}

export default function AccountDevicesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AccountDevicesPageContent />
    </Suspense>
  );
}
