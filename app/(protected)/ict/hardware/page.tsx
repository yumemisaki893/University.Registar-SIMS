import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { HardwareDeviceForm } from "@/components/enterprise/forms";

async function IctHardwarePageContent() {
  await requireRole("ICT_ADMIN", "ICT_SENIOR", "ADMIN");
  const [devices, campuses] = await Promise.all([
    prisma.hardwareDevice.findMany({ orderBy: { code: "asc" }, include: { campus: { select: { code: true } }, _count: { select: { jobs: true } } } }).catch(() => []),
    prisma.institutionCampus.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Hardware Devices</h1>
      <p className="text-sm text-muted-foreground">Driver contract in <span className="font-mono">lib/hardware/driver.ts</span>. Devices without an HTTP endpoint use the simulated transport (job acknowledged, output artifact echoed — never fabricated telemetry). Daily health sweep at 06:00 UTC.</p>
      <HardwareDeviceForm campuses={campuses} />
      <div className="space-y-2">
        {devices.map((d) => (
          <Link key={d.id} href={`/ict/hardware/${d.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{d.name}</span>
            <Badge variant="outline">{d.code}</Badge>
            <Badge>{d.deviceType.replace(/_/g, " ")}</Badge>
            <Badge variant="secondary">{d.campus.code}</Badge>
            <span className="text-muted-foreground">{d._count.jobs} jobs · {d.lastHealthStatus ?? "never checked"}{d.lastHealthCheckAt ? ` · ${d.lastHealthCheckAt.toISOString().slice(0, 16).replace("T", " ")}` : ""}</span>
          </Link>
        ))}
        {devices.length === 0 && <p className="text-sm text-muted-foreground">No devices registered.</p>}
      </div>
      <p className="text-sm"><Link className="underline" href="/ict/hardware/jobs">Global job queue →</Link></p>
    </section>
  );
}

export default function IctHardwarePage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IctHardwarePageContent />
    </Suspense>
  );
}
