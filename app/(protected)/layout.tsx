import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/guards";
import { UnauthorizedError } from "@/lib/auth/errors";
import { AppShell } from "@/components/layout/app-shell";
import { getTranslations } from "next-intl/server";

/**
 * Protected group layout: fetches the session server-side via requireUser()
 * (middleware already redirected unauthenticated users; this is defense in depth).
 * The session read sits behind Suspense per Cache Components guidance.
 */
async function ProtectedShell({ children }: { children: React.ReactNode }) {
  let user;
  try {
    user = await requireUser();
  } catch (err) {
    if (err instanceof UnauthorizedError) redirect("/login");
    throw err;
  }
  const tc = await getTranslations("common").catch(() => null);
  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >
        {tc && tc.has("skipToContent") ? tc("skipToContent") : "Skip to content"}
      </a>
      <AppShell user={user}>{children}</AppShell>
    </>
  );
}

export default function ProtectedLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
          Loading registrar shell…
        </div>
      }
    >
      <ProtectedShell>{children}</ProtectedShell>
    </Suspense>
  );
}
