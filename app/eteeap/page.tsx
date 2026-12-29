import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { EteeapApplyForm } from "@/components/continuing/forms";
import { eteeapMinExperienceYears } from "@/lib/continuing/schemas";


async function EteeapPublicPageContent() {
  const minYears = eteeapMinExperienceYears();
  const curricula = await prisma.curriculum.findMany({
    where: { isActive: true },
    orderBy: [{ program: "asc" }, { version: "desc" }],
    take: 100,
    select: { id: true, program: true, version: true },
  }).catch(() => []);
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 py-10">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold">ETEEAP — Expanded Tertiary Education Equivalency and Accreditation Program</h1>
        <p className="text-sm text-muted-foreground">
          ETEEAP lets working professionals earn a degree by having prior work experience, non-formal training, and
          professional certifications assessed and credited toward a CHED program. A panel of trained assessors
          reviews your portfolio, interviews you, and may test your competencies before recommending equivalency.
        </p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Minimum {minYears} years of relevant work experience (CHED requirement — set via ETEEAP_MIN_EXPERIENCE_YEARS).</li>
          <li>High school / senior high school completion is required.</li>
          <li>Assessment panel of at least 3 ETEEAP assessors; deliberation minutes and a signed decision letter are produced.</li>
          <li>Approved credits become completed courses on your transcript; remaining subjects are taken at the institution.</li>
        </ul>
      </div>
      {curricula.length ? (
        <EteeapApplyForm curricula={curricula} />
      ) : (
        <p className="text-sm text-destructive">No active curricula are available for ETEEAP applications right now.</p>
      )}
      <p className="text-xs text-muted-foreground">Already applied? Track your status at <span className="font-mono">/eteeap/&lt;application-number&gt;</span> (e.g. /eteeap/ETEEAP-2026-00001).</p>
    </main>
  );
}

export default function EteeapPublicPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <EteeapPublicPageContent />
    </Suspense>
  );
}
