import { Suspense } from "react";
import { getStudent } from "@/lib/sis/actions";
import { getCurrentUser } from "@/lib/auth/session";
import { StudentForm, type StudentFormInitial } from "@/components/sis/student-form";
import { ForbiddenBoundary } from "@/components/layout/forbidden";

async function EditStudentPageContent({ params }: PageProps<"/students/[id]/edit">) {
  const { id } = await params;
  const [result, user] = await Promise.all([getStudent(id), getCurrentUser()]);

  if (!result.ok) {
    return <ForbiddenBoundary error={new Error(result.error.message)} />;
  }
  if (!user || (user.role !== "ADMIN" && user.role !== "REGISTRAR")) {
    return <ForbiddenBoundary error={new Error("This action requires one of: ADMIN, REGISTRAR.")} />;
  }

  const s = result.data as unknown as StudentFormInitial & { id: string };
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Edit Student — {s.studentId}</h1>
      <StudentForm mode="edit" initial={s} canCorrectIdentifier={user.role === "ADMIN"} />
    </section>
  );
}

export default function EditStudentPage(props: Parameters<typeof EditStudentPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <EditStudentPageContent {...props} />
    </Suspense>
  );
}
