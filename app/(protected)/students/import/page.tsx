import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth/session";
import { ImportClient } from "@/components/sis/import-client";
import { ForbiddenBoundary } from "@/components/layout/forbidden";

async function ImportStudentsPageContent() {
  const user = await getCurrentUser();
  if (!user || (user.role !== "ADMIN" && user.role !== "REGISTRAR")) {
    return <ForbiddenBoundary error={new Error("This action requires one of: ADMIN, REGISTRAR.")} />;
  }
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Import Students (CSV)</h1>
      <ImportClient />
    </section>
  );
}

export default function ImportStudentsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ImportStudentsPageContent />
    </Suspense>
  );
}
