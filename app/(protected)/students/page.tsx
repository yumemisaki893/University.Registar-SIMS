import { Suspense } from "react";
import { searchStudents } from "@/lib/sis/actions";
import { studentSearchSchema } from "@/lib/sis/schemas";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth/session";
import { StudentsTable, type StudentRow } from "@/components/sis/students-table";
import { PaginationFooter, StudentsToolbar } from "@/components/sis/students-toolbar";
import { ForbiddenBoundary } from "@/components/layout/forbidden";

// searchParams is a Promise in Next 16 — always awaited (here, inside Suspense).
async function StudentsContent({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const parsed = studentSearchSchema.safeParse({
    q: typeof raw.q === "string" ? raw.q : "",
    program: typeof raw.program === "string" && raw.program ? raw.program : undefined,
    yearLevel: typeof raw.yearLevel === "string" && raw.yearLevel ? raw.yearLevel : undefined,
    status: typeof raw.status === "string" && raw.status ? raw.status : undefined,
    page: typeof raw.page === "string" ? raw.page : 1,
    pageSize: typeof raw.pageSize === "string" ? raw.pageSize : 10,
  });
  const state = parsed.success
    ? parsed.data
    : { q: "", program: undefined, yearLevel: undefined, status: undefined, page: 1, pageSize: 10 as const };

  const [result, programs, user] = await Promise.all([
    searchStudents(state),
    prisma.student.findMany({ where: { softDeleted: false }, select: { program: true }, distinct: ["program"], orderBy: { program: "asc" } }).catch(() => []),
    getCurrentUser(),
  ]);

  if (!result.ok) {
    return <ForbiddenBoundary forbidden={result.error.code === "FORBIDDEN"} error={new Error(result.error.message)} />;
  }

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Students</h1>
      <StudentsToolbar
        initial={state}
        programs={programs.map((p) => p.program)}
        showNew={user?.role === "ADMIN" || user?.role === "REGISTRAR"}
      />
      <StudentsTable
        rows={result.data.rows as unknown as StudentRow[]}
        canModerate={user?.role === "ADMIN"}
      />
      <PaginationFooter state={state} total={result.data.total} totalPages={result.data.totalPages} />
    </section>
  );
}

function StudentsSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="h-7 w-32 animate-pulse rounded bg-muted" />
      <div className="h-9 w-full animate-pulse rounded bg-muted" />
      <div className="h-64 w-full animate-pulse rounded bg-muted" />
    </div>
  );
}

export default function StudentsPage({ searchParams }: PageProps<"/students">) {
  return (
    <Suspense fallback={<StudentsSkeleton />}>
      <StudentsContent searchParams={searchParams} />
    </Suspense>
  );
}
