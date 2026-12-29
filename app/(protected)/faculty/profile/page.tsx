import { Suspense } from "react";
import { getCurrentFaculty } from "@/lib/faculty/actions";
import { prisma } from "@/lib/prisma";
import { FacultyProfileForm } from "@/components/faculty/profile-form";
import { computeOutcomeAttainment } from "@/lib/obe/attainment";

async function FacultyProfilePageContent({ searchParams }: PageProps<"/faculty/profile">) {
  const faculty = await getCurrentFaculty();
  const sp = await searchParams;
  const pastOnly = sp?.past === "1";

  const sections = await prisma.section.findMany({
    where: { facultyId: faculty.id },
    orderBy: { term: { startDate: "desc" } },
    include: { subject: true, term: true },
  });
  const visible = pastOnly ? sections.filter((s) => s.term.endDate < new Date()) : sections;
  const firstStudent = sections[0]
    ? await prisma.enrollment.findFirst({ where: { sectionId: sections[0].id, status: "COMPLETED", gradeApproved: true }, select: { studentId: true } })
    : null;
  const sampleAttainment = firstStudent ? await computeOutcomeAttainment(firstStudent.studentId) : [];

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Faculty Profile</h1>
      <dl className="grid max-w-xl gap-1 rounded-md border p-4 text-sm sm:grid-cols-2">
        <div className="flex justify-between"><dt className="text-muted-foreground">Name</dt><dd>{faculty.lastName}, {faculty.firstName}</dd></div>
        <div className="flex justify-between"><dt className="text-muted-foreground">Employee ID</dt><dd>{faculty.employeeId}</dd></div>
        <div className="flex justify-between"><dt className="text-muted-foreground">Email</dt><dd>{faculty.email}</dd></div>
        <div className="flex justify-between"><dt className="text-muted-foreground">Department</dt><dd>{faculty.department}</dd></div>
        <div className="flex justify-between"><dt className="text-muted-foreground">Position</dt><dd>{faculty.position}</dd></div>
        <div className="flex justify-between"><dt className="text-muted-foreground">Status</dt><dd>{faculty.employmentStatus}</dd></div>
      </dl>
      <p className="max-w-xl text-xs text-muted-foreground">
        Email changes go through an Admin request (like student rectification) — contact the registrar to update your institutional email.
      </p>
      <FacultyProfileForm initial={faculty} />

      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold">Assigned sections</h2>
          <a className="text-sm underline" href={pastOnly ? "/faculty/profile" : "/faculty/profile?past=1"}>
            {pastOnly ? "Show all terms" : "Past terms only"}
          </a>
        </div>
        <ul className="space-y-1 text-sm">
          {visible.map((s) => (
            <li key={s.id} className="rounded-md border px-3 py-2">
              {s.term.code} · {s.subject.code} {s.sectionCode} · {s.enrolledCount}/{s.capacity}
            </li>
          ))}
          {visible.length === 0 && <li className="text-muted-foreground">No sections.</li>}
        </ul>
        {sampleAttainment.length > 0 && (
          <div className="rounded-md border p-3 text-sm">
            <p className="font-medium">Example assessed attainment (most recent section student)</p>
            <ul className="mt-1 space-y-1">
              {sampleAttainment.map((a) => (
                <li key={a.programOutcome.code}>{a.programOutcome.code}: {Math.round(a.attainmentRatio * 100)}%{a.inferred ? " (inferred)" : " (assessed)"}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

export default function FacultyProfilePage(props: Parameters<typeof FacultyProfilePageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <FacultyProfilePageContent {...props} />
    </Suspense>
  );
}
