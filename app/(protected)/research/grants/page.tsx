import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { GrantForm } from "@/components/research/forms";

async function ResearchGrantsPageContent({ searchParams }: PageProps<"/research/grants">) {
  await requireRole("RESEARCH_DIRECTOR", "ADMIN", "FACULTY", "DEPARTMENT_HEAD", "ICT_SENIOR");
  const sp = await searchParams;
  const status = typeof sp?.status === "string" ? sp.status : undefined;
  const [grants, agencies, faculty, centers] = await Promise.all([
    prisma.researchGrant.findMany({
      where: { ...(status ? { status: status as never } : {}) },
      orderBy: { createdAt: "desc" }, take: 100,
      include: { agency: { select: { code: true } }, leadFaculty: { select: { firstName: true, lastName: true } } },
    }).catch(() => []),
    prisma.fundingAgency.findMany({ where: { isActive: true }, orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
    prisma.faculty.findMany({ where: { isActive: true, isResearchFaculty: true }, orderBy: { lastName: "asc" }, take: 100, select: { id: true, firstName: true, lastName: true } }).catch(() => []),
    prisma.researchCenter.findMany({ where: { isActive: true }, orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Research Grants</h1>
      <GrantForm agencies={agencies} faculty={faculty.map((f) => ({ id: f.id, label: `${f.lastName}, ${f.firstName}` }))} centers={centers} />
      <form method="get" className="flex gap-2">
        <select name="status" defaultValue={status ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
          <option value="">All statuses</option>
          {["PROPOSAL", "SUBMITTED", "APPROVED", "ACTIVE", "EXTENDED", "COMPLETED", "TERMINATED", "SUSPENDED", "CLOSED"].map((s) => <option key={s}>{s}</option>)}
        </select>
        <button className="h-9 rounded-md bg-primary px-3 text-sm text-primary-foreground" type="submit">Filter</button>
      </form>
      <div className="space-y-2">
        {grants.map((g) => (
          <Link key={g.id} href={`/research/grants/${g.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{g.title}</span>
            <Badge variant="outline">{g.agency.code} · {g.grantNumber}</Badge>
            <Badge>{g.status.replace(/_/g, " ")}</Badge>
            <span className="text-muted-foreground">{g.currency} {Number(g.totalAmount).toLocaleString()} · released {Number(g.releasedAmount).toLocaleString()} · utilized {Number(g.utilizedAmount).toLocaleString()} · {g.leadFaculty.lastName}</span>
          </Link>
        ))}
        {grants.length === 0 && <p className="text-sm text-muted-foreground">No grants match.</p>}
      </div>
    </section>
  );
}

export default function ResearchGrantsPage(props: Parameters<typeof ResearchGrantsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ResearchGrantsPageContent {...props} />
    </Suspense>
  );
}
