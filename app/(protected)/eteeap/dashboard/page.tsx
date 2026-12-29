import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function EteeapDashboardPageContent() {
  await requireRole("CE_ADMINISTRATOR", "FACULTY", "ADMIN");
  const [pending, scheduled, deliberation, decisionsDue] = await Promise.all([
    prisma.eTEEAPApplication.count({ where: { status: { in: ["APPLICATION", "DOCUMENT_REVIEW"] } } }).catch(() => 0),
    prisma.eTEEAPApplication.count({ where: { status: { in: ["ASSESSMENT_SCHEDULED", "ASSESSMENT_IN_PROGRESS"] } } }).catch(() => 0),
    prisma.eTEEAPApplication.count({ where: { status: "PANEL_DELIBERATION" } }).catch(() => 0),
    prisma.eTEEAPApplication.count({ where: { status: "DECISION_PENDING" } }).catch(() => 0),
  ]);
  const recent = await prisma.eTEEAPApplication.findMany({ orderBy: { submittedAt: "desc" }, take: 10, select: { id: true, applicationNumber: true, applicantName: true, targetProgram: true, status: true, submittedAt: true } }).catch(() => []);
  const cards: Array<[string, number, string]> = [
    ["Awaiting document review", pending, "/eteeap/applications"],
    ["Assessments scheduled/in progress", scheduled, "/eteeap/assessments"],
    ["In panel deliberation", deliberation, "/eteeap/applications"],
    ["Decisions due", decisionsDue, "/eteeap/decisions"],
  ];
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">ETEEAP Dashboard</h1>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(([label, value, href]) => (
          <Link key={label} href={href} className="rounded-md border p-4">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="text-3xl font-semibold">{value}</p>
          </Link>
        ))}
      </div>
      <div className="space-y-2">
        {recent.map((a) => (
          <Link key={a.id} href={`/eteeap/applications/${a.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{a.applicantName}</span>
            <Badge variant="outline">{a.applicationNumber}</Badge>
            <Badge>{a.status.replace(/_/g, " ")}</Badge>
            <span className="text-muted-foreground">{a.targetProgram} · {a.submittedAt.toISOString().slice(0, 10)}</span>
          </Link>
        ))}
        {recent.length === 0 && <p className="text-sm text-muted-foreground">No applications yet.</p>}
      </div>
    </section>
  );
}

export default function EteeapDashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <EteeapDashboardPageContent />
    </Suspense>
  );
}
