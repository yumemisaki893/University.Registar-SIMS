"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ForbiddenBoundary } from "@/components/layout/forbidden";

/** Root error boundary — friendly copy only, never a stack trace. Copy button uses digest/Sentry id when present. */
export default function RootError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [copied, setCopied] = useState(false);
  const errorId = error.digest ?? error.name;

  // Role/permission-flavored errors render the 403 UI (same detection as ForbiddenBoundary).
  return (
    <main className="mx-auto max-w-md space-y-3 p-6 py-10 text-center">
      <ForbiddenBoundary error={error} />
      <div className="flex items-center justify-center gap-2">
        <Button variant="outline" size="sm" onClick={() => reset()}>Try again</Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={async () => {
            await navigator.clipboard.writeText(errorId).catch(() => undefined);
            setCopied(true);
          }}
        >
          {copied ? "Copied" : "Copy error ID"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Error ID: {errorId}</p>
    </main>
  );
}
