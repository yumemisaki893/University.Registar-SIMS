import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { AssessmentForm } from "@/components/enterprise/forms";

async function CompliancePageContent() {
  await requireRole("ADMIN", "ICT_ADMIN", "ICT_SENIOR");
  const [controls, assessments] = await Promise.all([
    prisma.complianceControl.findMany({ orderBy: [{ frameworkCode: "asc" }, { controlId: "asc" }], select: { id: true, frameworkCode: true, controlId: true, title: true, category: true, implementationStatus: true, lastReviewedAt: true, _count: { select: { evidenceLinks: true } } } }).catch(() => []),
    prisma.complianceAssessment.findMany({ orderBy: { assessmentDate: "desc" }, take: 20 }).catch(() => []),
  ]);
  const byFramework = new Map<string, Array<(typeof controls)[number]>>();
  for (const c of controls) {
    if (!byFramework.has(c.frameworkCode)) byFramework.set(c.frameworkCode, []);
    byFramework.get(c.frameworkCode)!.push(c);
  }
  const heat = (status: string) => status === "VERIFIED" ? "default" : status === "IMPLEMENTED" ? "default" : status === "IN_PROGRESS" ? "secondary" : status === "NOT_APPLICABLE" ? "outline" : "destructive";
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">ISO 27001 / SOC 2 Readiness</h1>
      <p className="text-sm text-muted-foreground">Readiness tracking only — this system produces evidence; it does not claim certification. The institution engages an accredited certification body.</p>
      {[...byFramework.entries()].map(([framework, rows]) => (
        <div key={framework} className="space-y-2">
          <h2 className="font-semibold">{framework} ({rows.length} controls)</h2>
          <div className="space-y-1">
            {rows.map((c) => (
              <Link key={c.id} href={`/compliance/${c.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
                <span className="font-mono text-xs">{c.controlId}</span>
                <span className="font-medium">{c.title}</span>
                <Badge variant="outline">{c.category}</Badge>
                <Badge variant={heat(c.implementationStatus) as never}>{c.implementationStatus.replace(/_/g, " ")}</Badge>
                <span className="text-muted-foreground">{c._count.evidenceLinks} linked artifacts{c.lastReviewedAt ? ` · reviewed ${c.lastReviewedAt.toISOString().slice(0, 10)}` : ""}</span>
              </Link>
            ))}
          </div>
        </div>
      ))}
      {controls.length === 0 && <p className="text-sm text-muted-foreground">No controls seeded yet (db:seed creates the starter set).</p>}
      <AssessmentForm />
      <div className="space-y-1">
        <h2 className="font-semibold">Assessments</h2>
        {assessments.map((a) => (
          <p key={a.id} className="text-sm">{a.frameworkCode} · {a.assessorName} · {a.assessmentDate.toISOString().slice(0, 10)}{a.overallScore !== null ? ` · score ${a.overallScore}` : ""}{a.reportBlobUrl ? <> · <a className="underline" href={a.reportBlobUrl} target="_blank" rel="noreferrer">report</a></> : ""}</p>
        ))}
        {assessments.length === 0 && <p className="text-sm text-muted-foreground">None recorded.</p>}
      </div>
    </section>
  );
}

export default function CompliancePage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CompliancePageContent />
    </Suspense>
  );
}
