import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { HostCompanyForm, SupervisorForm, VerifyCompanyButton } from "@/components/phase13/forms";

async function OjtCompaniesPageContent() {
  await requireRole("ADMIN", "OJT_COORDINATOR", "REGISTRAR");
  const [companies, supervisors] = await Promise.all([
    prisma.hostCompany.findMany({ orderBy: { name: "asc" }, include: { supervisors: true, _count: { select: { placements: true } } } }).catch(() => []),
    prisma.companySupervisor.findMany({ include: { company: { select: { name: true } } }, take: 100 }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Host Companies</h1>
      <HostCompanyForm />
      <SupervisorForm companies={companies.map((c) => ({ id: c.id, label: c.name }))} />
      <div className="space-y-2">
        {companies.map((c) => (
          <div key={c.id} className="space-y-1 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{c.name}</span>
              <Badge variant="outline">{c.industry}</Badge>
              <Badge variant={c.isVerified ? "default" : "secondary"}>{c.isVerified ? "MOA verified" : "unverified"}</Badge>
              <span className="text-muted-foreground">{c.city}, {c.province} ({c.region}) · {c._count.placements} placements · {c.supervisors.length} supervisors</span>
              {!c.isVerified && <span className="ml-auto"><VerifyCompanyButton companyId={c.id} /></span>}
            </div>
            {c.moaExpiresAt && <p className="text-xs text-muted-foreground">MOA expires {c.moaExpiresAt.toISOString().slice(0, 10)}</p>}
            {supervisors.filter((s) => s.companyId === c.id).map((s) => (
              <p key={s.id} className="text-xs text-muted-foreground">Supervisor: {s.firstName} {s.lastName} ({s.position}) — {s.email}</p>
            ))}
          </div>
        ))}
        {companies.length === 0 && <p className="text-sm text-muted-foreground">No host companies.</p>}
      </div>
    </section>
  );
}

export default function OjtCompaniesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <OjtCompaniesPageContent />
    </Suspense>
  );
}
