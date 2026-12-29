import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";

/** Root landing: signed-in → /dashboard, otherwise → /login. (proxy.ts also gates "/".) */
async function RootGate(): Promise<null> {
  const user = await getCurrentUser();
  redirect(user ? "/dashboard" : "/login");
}

export default function HomePage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Redirecting…</p>}>
      <RootGate />
    </Suspense>
  );
}
