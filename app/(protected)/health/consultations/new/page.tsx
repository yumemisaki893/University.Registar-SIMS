import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { ConsultationForm } from "@/components/campus/forms";

async function NewConsultationPageContent() {
  await requireRole("HEALTH_OFFICER", "ADMIN");
  const students = await prisma.student.findMany({
    where: { softDeleted: false }, orderBy: { lastName: "asc" }, take: 200,
    select: { id: true, studentId: true, firstName: true, lastName: true },
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Walk-in Consultation</h1>
      <p className="text-sm text-muted-foreground">Select a student record page to open their full consultation form, or pick below (first in list).</p>
      {students[0] && <ConsultationForm studentId={students[0].id} />}
      <ul className="space-y-1 text-sm">
        {students.slice(0, 20).map((s) => (
          <li key={s.id}><a className="underline" href={`/health/students/${s.id}`}>{s.lastName}, {s.firstName} ({s.studentId})</a></li>
        ))}
      </ul>
    </section>
  );
}

export default function NewConsultationPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <NewConsultationPageContent />
    </Suspense>
  );
}
