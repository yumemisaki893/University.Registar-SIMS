import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth/session";
import { StudentForm } from "@/components/sis/student-form";
import { ForbiddenBoundary } from "@/components/layout/forbidden";

async function NewStudentPageContent() {
  const user = await getCurrentUser();
  if (!user || (user.role !== "ADMIN" && user.role !== "REGISTRAR")) {
    return <ForbiddenBoundary error={new Error("This action requires one of: ADMIN, REGISTRAR.")} />;
  }
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">New Student</h1>
      <StudentForm mode="create" />
    </section>
  );
}

export default function NewStudentPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <NewStudentPageContent />
    </Suspense>
  );
}
