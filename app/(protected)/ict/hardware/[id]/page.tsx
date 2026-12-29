import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { HardwareJobForm } from "@/components/enterprise/forms";

async function IctHardwareDetailPageContent({ params }: PageProps<"/ict/hardware/[id]">) {
  await requireRole("ICT_ADMIN", "ICT_SENIOR", "ADMIN");
  const { id } = await params;
  const device = await prisma.hardwareDevice.findUnique({
    where: { id },
    include: { campus: { select: { code: true, name: true } }, jobs: { orderBy: { queuedAt: "desc" }, take: 50 } },
  }).catch(() => null);
  if (!device) return <p className="text-sm text-destructive">Device not found.</p>;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{device.name}</h1>
        <Badge variant="outline">{device.code}</Badge>
        <Badge>{device.deviceType.replace(/_/g, " ")}</Badge>
        <Badge variant="secondary">{device.campus.code}</Badge>
      </div>
      <p className="text-sm text-muted-foreground">
        {device.manufacturer ?? "—"} {device.model ?? ""} · serial {device.serialNumber ?? "—"} · endpoint {device.apiEndpointUrl ?? "none (simulated transport)"} · health: {device.lastHealthStatus ?? "never checked"}
      </p>
      <HardwareJobForm deviceId={device.id} />
      <div className="space-y-1">
        <h2 className="font-semibold">Job history</h2>
        {device.jobs.map((j) => (
          <div key={j.id} className="flex flex-wrap items-center gap-2 rounded border p-2 text-sm">
            <span className="font-mono text-xs">{j.queuedAt.toISOString().slice(0, 19).replace("T", " ")}</span>
            <span className="font-medium">{j.jobType}</span>
            <Badge variant={j.status === "SUCCESS" ? "default" : j.status === "QUEUED" || j.status === "IN_PROGRESS" ? "secondary" : "destructive"}>{j.status}</Badge>
            {j.outputBlobUrl && <a className="underline" href={j.outputBlobUrl} target="_blank" rel="noreferrer">output</a>}
            {j.errorMessage && <span className="text-destructive">{j.errorMessage}</span>}
          </div>
        ))}
        {device.jobs.length === 0 && <p className="text-sm text-muted-foreground">No jobs yet.</p>}
      </div>
    </section>
  );
}

export default function IctHardwareDetailPage(props: Parameters<typeof IctHardwareDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IctHardwareDetailPageContent {...props} />
    </Suspense>
  );
}
