import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { OrgRecognitionButtons, RegisterOrgForm } from "@/components/campus/forms";

async function OrgsRegistryPageContent() {
  const user = await requireRole("ADMIN", "STUDENT_AFFAIRS_COORDINATOR", "REGISTRAR", "STUDENT", "FACULTY");
  const rows = await prisma.studentOrg.findMany({
    orderBy: { name: "asc" },
    include: { adviser: { select: { firstName: true, lastName: true } }, _count: { select: { memberships: true } } },
    take: 100,
  }).catch(() => []);
  const advisers = await prisma.faculty.findMany({
    where: { isActive: true }, orderBy: { lastName: "asc" }, take: 100,
    select: { id: true, firstName: true, lastName: true },
  }).catch(() => []);
  const canManage = user.role === "ADMIN" || user.role === "STUDENT_AFFAIRS_COORDINATOR";
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Organization Registry</h1>
      <RegisterOrgForm advisers={advisers.map((a) => ({ id: a.id, label: `${a.lastName}, ${a.firstName}` }))} />
      <div className="space-y-2">
        {rows.map((o) => (
          <div key={o.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <Link className="font-medium underline" href={`/orgs/${o.id}`}>{o.name}</Link>
            <span className="font-mono text-xs">{o.code}</span>
            <Badge variant="outline">{o.category}</Badge>
            <Badge variant={o.status === "RECOGNIZED" ? "default" : "secondary"}>{o.status.replace(/_/g, " ")}</Badge>
            <span className="text-muted-foreground">Adviser: {o.adviser.lastName} · {o._count.memberships} members</span>
            {canManage && o.status === "PENDING_RECOGNITION" && <span className="ml-auto"><OrgRecognitionButtons orgId={o.id} /></span>}
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No organizations registered.</p>}
      </div>
    </section>
  );
}

export default function OrgsRegistryPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <OrgsRegistryPageContent />
    </Suspense>
  );
}
