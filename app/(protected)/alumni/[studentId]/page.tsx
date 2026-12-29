import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { AlumniForm } from "@/components/alumni/alumni-form";
import { Badge } from "@/components/ui/badge";

async function AlumniDetailPageContent({ params }: PageProps<"/alumni/[studentId]">) {
  await requireRole("ADMIN", "REGISTRAR");
  const { studentId } = await params;
  const alumni = await prisma.alumniRecord.findUnique({
    where: { studentId },
    include: { student: true, curriculum: true },
  });
  if (!alumni) return <p className="text-sm text-destructive">Alumni record not found (student has not graduated).</p>;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{alumni.student.lastName}, {alumni.student.firstName} ({alumni.student.studentId})</h1>
        {alumni.honors && <Badge>{alumni.honors}</Badge>}
      </div>
      <dl className="grid max-w-xl gap-1 rounded-md border p-4 text-sm sm:grid-cols-2">
        <div className="flex justify-between"><dt className="text-muted-foreground">Degree</dt><dd>{alumni.degreeTitle}</dd></div>
        <div className="flex justify-between"><dt className="text-muted-foreground">Graduated</dt><dd>{alumni.graduatedAt.toISOString().slice(0, 10)}</dd></div>
        <div className="flex justify-between"><dt className="text-muted-foreground">Curriculum</dt><dd>{alumni.curriculum.program} v{alumni.curriculum.version}</dd></div>
        <div className="flex justify-between"><dt className="text-muted-foreground">Consent</dt><dd>{alumni.consentToContact ? "yes" : "no"}</dd></div>
      </dl>
      <AlumniForm studentId={studentId} initial={alumni} />
    </section>
  );
}

export default function AlumniDetailPage(props: Parameters<typeof AlumniDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AlumniDetailPageContent {...props} />
    </Suspense>
  );
}
