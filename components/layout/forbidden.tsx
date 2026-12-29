import Link from "next/link";

/** Presentational 403 UI — used by the /403 page AND the error boundary. No role logic here. */
export function ForbiddenContent() {
  return (
    <section className="mx-auto max-w-md space-y-3 py-10 text-center">
      <p className="text-5xl font-semibold text-muted-foreground">403</p>
      <h1 className="text-xl font-semibold">Access denied</h1>
      <p className="text-sm text-muted-foreground">
        Your role is not permitted to view this section. If you believe this is a mistake, contact a registrar
        administrator.
      </p>
      <Link href="/dashboard" className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground">
        Back to dashboard
      </Link>
    </section>
  );
}

/** 403 boundary component: renders ForbiddenContent for ForbiddenError, generic copy otherwise. */
export function ForbiddenBoundary({ error, forbidden }: { error?: Error | null; forbidden?: boolean }) {
  const isForbidden =
    forbidden ??
    (!error || error.name === "ForbiddenError" || /requires one of|not permitted|FORBIDDEN|may only/i.test(error.message ?? ""));
  if (isForbidden) return <ForbiddenContent />;
  return (
    <section className="mx-auto max-w-md space-y-3 py-10 text-center">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="text-sm text-muted-foreground">An unexpected error occurred. Please try again.</p>
    </section>
  );
}
