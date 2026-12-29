import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { OPENAPI_SPEC } from "@/lib/api/openapi";

async function ApiDocsPageContent() {
  await requireRole("ADMIN", "REGISTRAR");
  const json = JSON.stringify(OPENAPI_SPEC, null, 2);
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Partner API Documentation</h1>
        <a
          className="ml-auto inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
          href={`data:application/json;charset=utf-8,${encodeURIComponent(json)}`}
          download="registrar-openapi.json"
        >
          Download OpenAPI JSON
        </a>
      </div>
      <p className="max-w-prose text-sm text-muted-foreground">
        OAuth2 client-credentials (server-to-server) and authorization-code (user-delegated) flows under /api/v1.
        Scopes: lrn:verify, transfer:verify, document:verify, student:read:minimal, enrollment:read:count_only.
        Per-client rate limits return 429 with Retry-After; every request is logged to ApiRequestLog.
      </p>
      <pre className="max-h-[60vh] overflow-auto rounded-md border bg-muted p-3 text-xs">{json}</pre>
    </section>
  );
}

export default function ApiDocsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ApiDocsPageContent />
    </Suspense>
  );
}
