import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { verifyPublic } from "@/lib/verify/actions";

async function VerifyDetailPageContent({ params, searchParams }: PageProps<"/verify/[sid]">) {
  const { sid } = await params;
  const sp = await searchParams;
  const token = typeof sp?.t === "string" ? sp.t : null;
  const result = await verifyPublic(sid, token);

  return (
    <main className="mx-auto max-w-md space-y-4 p-4 py-10">
      <h1 className="text-2xl font-semibold">ID Verification</h1>
      <div
        role="status"
        className={`rounded-md border p-3 text-sm ${result.valid ? "border-green-300 bg-green-50 dark:border-green-800 dark:bg-green-950" : "border-destructive/40 bg-destructive/5"}`}
      >
        <p className="font-semibold">{result.valid ? "This ID is valid" : "This ID is not valid"}</p>
        {result.reason === "revoked" && <p className="mt-1 text-muted-foreground">This ID has been revoked.</p>}
        {result.reason === "expired" && <p className="mt-1 text-muted-foreground">This ID has expired on {result.expiresAt?.slice(0, 10)}.</p>}
        {result.reason === "regenerate" && <p className="mt-1 text-muted-foreground">Old QR format — please regenerate your ID.</p>}
        {result.reason === "rate_limited" && <p className="mt-1 text-muted-foreground">Too many attempts. Retry in {result.retryAfterSeconds ?? 60}s.</p>}
      </div>

      {result.valid && (
        <div className="space-y-3 rounded-md border p-4">
          {result.frontPngUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={result.frontPngUrl} alt="ID card" className="w-full rounded" />
          )}
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between"><dt className="text-muted-foreground">Name</dt><dd>{result.studentNameMasked}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Program</dt><dd>{result.program}</dd></div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Status</dt>
              <dd><Badge>{result.status}</Badge></dd>
            </div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Issued</dt><dd>{result.issuedAt?.slice(0, 10)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Valid until</dt><dd>{result.expiresAt?.slice(0, 10)}</dd></div>
          </dl>
          {result.photoThumbUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={result.photoThumbUrl} alt="" className="size-16 rounded-full object-cover" />
          )}
        </div>
      )}
      <p className="text-xs text-muted-foreground">Attempts remaining this minute: {result.attemptsRemaining}</p>
    </main>
  );
}

export default function VerifyDetailPage(props: Parameters<typeof VerifyDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <VerifyDetailPageContent {...props} />
    </Suspense>
  );
}
