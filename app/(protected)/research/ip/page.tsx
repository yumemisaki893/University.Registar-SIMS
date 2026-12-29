import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { IpDisclosureForm } from "@/components/research/forms2";

async function IpPortfolioPageContent() {
  await requireRole("TECHNOLOGY_TRANSFER_OFFICER", "ADMIN", "RESEARCH_DIRECTOR", "FACULTY");
  const [disclosures, projects] = await Promise.all([
    prisma.iPDisclosure.findMany({ orderBy: { submittedAt: "desc" }, take: 100, include: { _count: { select: { applications: true } } } }).catch(() => []),
    prisma.researchProject.findMany({ orderBy: { title: "asc" }, take: 100, select: { id: true, title: true, code: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Intellectual Property Portfolio</h1>
      <IpDisclosureForm projects={projects.map((p) => ({ id: p.id, label: `${p.code} — ${p.title}` }))} />
      <div className="space-y-2">
        {disclosures.map((d) => (
          <Link key={d.id} href={`/research/ip/disclosures/${d.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{d.title}</span>
            <Badge variant="outline">{d.disclosureNumber}</Badge>
            <Badge>{String(d.status).replace(/_/g, " ")}</Badge>
            <span className="text-muted-foreground">{d.ipType.replace(/_/g, " ")} · {d._count.applications} applications</span>
          </Link>
        ))}
        {disclosures.length === 0 && <p className="text-sm text-muted-foreground">No disclosures yet.</p>}
      </div>
    </section>
  );
}

export default function IpPortfolioPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IpPortfolioPageContent />
    </Suspense>
  );
}
