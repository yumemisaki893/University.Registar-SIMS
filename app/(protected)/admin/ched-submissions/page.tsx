import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { chedConfig } from "@/lib/ched/submission-config";

async function ChedSubmissionsPageContent() {
  await requireRole("ADMIN", "REGISTRAR_DIRECTOR", "REGISTRAR");
  const cfg = chedConfig();
  const rows = await prisma.chedSubmission.findMany({ orderBy: { submittedAt: "desc" }, take: 100 }).catch(() => []);
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold">CHED Submissions</h1>
        <Link className="ml-auto text-sm underline" href="/admin/ched-submissions/new">New submission</Link>
      </div>
      <p className="text-sm text-muted-foreground">
        Mode: {cfg.sandbox ? "SANDBOX (simulated acceptance)" : (cfg.hemisEndpoint || cfg.heidaEndpoint) ? "live endpoints configured" : "MANUAL_OVERRIDE (no CHED endpoint configured — packages are prepared for portal upload; no endpoint is fabricated)"}.
      </p>
      <div className="space-y-2">
        {rows.map((s) => (
          <Link key={s.id} href={`/admin/ched-submissions/${s.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{s.submissionType.replace(/_/g, " ")}</span>
            <Badge variant="outline">{s.academicYear}{s.semester ? ` · ${s.semester}` : ""}</Badge>
            <Badge variant={s.status === "ACCEPTED" || s.status === "ACKNOWLEDGED" ? "default" : s.status === "MANUAL_OVERRIDE" ? "secondary" : s.status === "FAILED" || s.status === "RETRY_EXHAUSTED" ? "destructive" : "outline"}>{s.status.replace(/_/g, " ")}</Badge>
            <span className="text-muted-foreground">{String(s.submittedAt).slice(0, 10)} · attempts {s.attempts}{s.referenceNumber ? ` · ref ${s.referenceNumber}` : ""}</span>
          </Link>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No submissions yet.</p>}
      </div>
    </section>
  );
}

export default function ChedSubmissionsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ChedSubmissionsPageContent />
    </Suspense>
  );
}
