import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";

async function ResearchDashboardPageContent() {
  await requireRole("RESEARCH_DIRECTOR", "ADMIN", "DEPARTMENT_HEAD", "ICT_SENIOR", "FACULTY");
  const now = new Date();
  const [grants, projects, irbPending, repoPending, ipPending, reportsDue] = await Promise.all([
    prisma.researchGrant.count({ where: { status: "ACTIVE" } }).catch(() => 0),
    prisma.researchProject.count({ where: { status: "ACTIVE" } }).catch(() => 0),
    prisma.ethicsReviewApplication.count({ where: { status: { in: ["SUBMITTED", "SCREENED", "ASSIGNED", "UNDER_REVIEW", "MEETING_SCHEDULED", "DECISION_PENDING"] } } }).catch(() => 0),
    prisma.repositoryItem.count({ where: { status: "PENDING_REVIEW" } }).catch(() => 0),
    prisma.iPDisclosure.count({ where: { status: { in: ["SUBMITTED", "UNDER_TTC_REVIEW"] } } }).catch(() => 0),
    prisma.grantReport.count({ where: { status: "PENDING", dueDate: { lte: new Date(now.getTime() + 30 * 86400000) } } }).catch(() => 0),
  ]);
  const cards: Array<[string, number, string]> = [
    ["Active grants", grants, "/research/grants"],
    ["Active projects", projects, "/research/projects"],
    ["IRB pending", irbPending, "/irb/applications"],
    ["Repository pending review", repoPending, "/repository/items"],
    ["IP disclosures pending", ipPending, "/research/ip/disclosures"],
    ["Grant reports due ≤30d", reportsDue, "/research/reports"],
  ];
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Research Management Office</h1>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(([label, value, href]) => (
          <Link key={label} href={href} className="rounded-md border p-4">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="text-3xl font-semibold">{value}</p>
          </Link>
        ))}
      </div>
      <nav className="flex flex-wrap gap-3 text-sm underline">
        <Link href="/research/centers">Centers</Link><Link href="/research/grants">Grants</Link><Link href="/research/projects">Projects</Link><Link href="/research/faculty">Faculty profiles</Link><Link href="/research/irb">IRB queue</Link><Link href="/research/reports">Reports</Link><Link href="/research/ip">IP portfolio</Link><Link href="/research/faculty-development">Faculty development</Link><Link href="/research/publication-incentives">Publication incentives</Link>
      </nav>
    </section>
  );
}

export default function ResearchDashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ResearchDashboardPageContent />
    </Suspense>
  );
}
