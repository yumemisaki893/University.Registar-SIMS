import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { TermsClient } from "@/components/admin/terms-client";

async function TermsPageContent() {
  await requireRole("ADMIN");
  const terms = await prisma.term.findMany({
    orderBy: { startDate: "desc" },
    include: { window: true },
  });
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Terms & Enrollment Windows</h1>
      <TermsClient
        terms={terms.map((t) => ({
          id: t.id,
          code: t.code,
          label: t.label,
          academicYear: t.academicYear,
          semester: t.semester,
          active: t.active,
          enrollmentOpen: t.enrollmentOpen,
          window: t.window
            ? {
                opensAt: t.window.opensAt.toISOString(),
                closesAt: t.window.closesAt.toISOString(),
                maxUnits: t.window.maxUnits,
                minUnits: t.window.minUnits,
              }
            : null,
        }))}
      />
    </section>
  );
}

export default function TermsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <TermsPageContent />
    </Suspense>
  );
}
