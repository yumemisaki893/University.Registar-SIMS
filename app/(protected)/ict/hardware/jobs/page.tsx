import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function IctHardwareJobsPageContent() {
  await requireRole("ICT_ADMIN", "ICT_SENIOR", "ADMIN");
  const jobs = await prisma.hardwareJob.findMany({
    orderBy: { queuedAt: "desc" },
    take: 100,
    include: { device: { select: { id: true, code: true, name: true } } },
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Hardware Job Queue</h1>
      <div className="space-y-1">
        {jobs.map((j) => (
          <div key={j.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span className="font-mono text-xs">{j.queuedAt.toISOString().slice(0, 19).replace("T", " ")}</span>
            <Link className="font-medium underline" href={`/ict/hardware/${j.device.id}`}>{j.device.code}</Link>
            <span>{j.jobType}</span>
            <Badge variant={j.status === "SUCCESS" ? "default" : j.status === "QUEUED" || j.status === "IN_PROGRESS" ? "secondary" : "destructive"}>{j.status}</Badge>
            {j.outputBlobUrl && <a className="underline" href={j.outputBlobUrl} target="_blank" rel="noreferrer">output</a>}
            {j.errorMessage && <span className="text-destructive">{j.errorMessage}</span>}
          </div>
        ))}
        {jobs.length === 0 && <p className="text-sm text-muted-foreground">No jobs yet.</p>}
      </div>
    </section>
  );
}

export default function IctHardwareJobsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IctHardwareJobsPageContent />
    </Suspense>
  );
}
