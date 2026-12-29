import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ChedSubmissionActions } from "@/components/enterprise/forms";

async function ChedSubmissionDetailPageContent({ params }: PageProps<"/admin/ched-submissions/[id]">) {
  await requireRole("ADMIN", "REGISTRAR_DIRECTOR", "REGISTRAR");
  const { id } = await params;
  const sub = await prisma.chedSubmission.findUnique({
    where: { id },
    include: { logs: { orderBy: { attemptNumber: "desc" }, take: 20 }, campus: { select: { code: true } } },
  }).catch(() => null);
  if (!sub) return <p className="text-sm text-destructive">Submission not found.</p>;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{sub.submissionType.replace(/_/g, " ")}</h1>
        <Badge variant="outline">{sub.academicYear}</Badge>
        <Badge>{sub.status.replace(/_/g, " ")}</Badge>
        {sub.campus && <Badge variant="secondary">{sub.campus.code}</Badge>}
        <ChedSubmissionActions id={sub.id} status={sub.status} />
      </div>
      <div className="grid gap-2 rounded-md border p-4 text-sm sm:grid-cols-2">
        <p><strong>Digest:</strong> <span className="font-mono text-xs">{sub.payloadDigest}</span></p>
        <p><strong>Attempts:</strong> {sub.attempts}{sub.nextRetryAt ? ` · next retry ${sub.nextRetryAt.toISOString().slice(0, 16).replace("T", " ")}` : ""}</p>
        <p><strong>Reference:</strong> {sub.referenceNumber ?? "—"}</p>
        <p><strong>Submitted:</strong> {sub.submittedAt.toISOString().slice(0, 16).replace("T", " ")}</p>
        <p><a className="underline" href={sub.payloadBlobUrl} target="_blank" rel="noreferrer">Download signed payload package</a></p>
        {sub.acknowledgmentBlobUrl && <p><a className="underline" href={sub.acknowledgmentBlobUrl} target="_blank" rel="noreferrer">Acknowledgment</a></p>}
        {sub.errorMessage && <p className="text-destructive">Last error: {sub.errorMessage}</p>}
      </div>
      <div className="space-y-1">
        <h2 className="font-semibold">Attempt log</h2>
        {sub.logs.map((l) => (
          <div key={l.id} className="rounded border p-2 font-mono text-xs">
            #{l.attemptNumber} · {l.attemptAt.toISOString().slice(0, 19).replace("T", " ")} · HTTP {l.httpStatus ?? "—"}{l.errorCode ? ` · ${l.errorCode}` : ""} · {l.durationMs ?? "—"}ms
            {l.responseSnippet && <div className="mt-1 whitespace-pre-wrap">{l.responseSnippet}</div>}
            {l.errorMessage && <div className="text-destructive">{l.errorMessage}</div>}
          </div>
        ))}
        {sub.logs.length === 0 && <p className="text-sm text-muted-foreground">No attempts yet — submit or download the package for manual upload.</p>}
      </div>
    </section>
  );
}

export default function ChedSubmissionDetailPage(props: Parameters<typeof ChedSubmissionDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ChedSubmissionDetailPageContent {...props} />
    </Suspense>
  );
}
