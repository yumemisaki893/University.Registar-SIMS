"use client";

import { ForbiddenBoundary } from "@/components/layout/forbidden";

/** Route error boundary for the protected group — maps ForbiddenError to the 403 UI. */
export default function ProtectedError({ error }: { error: Error & { digest?: string } }) {
  return <ForbiddenBoundary error={error} />;
}
