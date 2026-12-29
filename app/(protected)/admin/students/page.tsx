import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";

/**
 * Admin-only placeholder route. Defense in depth: proxy.ts redirects non-ADMIN
 * roles to /403 before render; requireRole throws ForbiddenError here, which the
 * (protected) error boundary renders as the 403 UI.
 */
async function AdminStudentsPageContent() {
  await requireRole("ADMIN");
  return (
    <section className="space-y-2">
      <h1 className="text-xl font-semibold">Admin · Students</h1>
      <p className="text-sm text-muted-foreground">Admin-only placeholder — student administration arrives in the SIS phase.</p>
    </section>
  );
}

export default function AdminStudentsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AdminStudentsPageContent />
    </Suspense>
  );
}
