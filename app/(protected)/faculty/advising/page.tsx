import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ForbiddenBoundary } from "@/components/layout/forbidden";
import { OrgEventApproveButtons, OrgRecognitionButtons } from "@/components/campus/forms";

async function FacultyAdvisingPageContent() {
  const user = await requireRole("FACULTY", "ADMIN");
  const faculty = await prisma.faculty.findFirst({ where: { userId: user.id }, select: { id: true } }).catch(() => null);
  if (!faculty && user.role !== "ADMIN") {
    return <ForbiddenBoundary forbidden error={new Error("No faculty record linked to your account.")} />;
  }
  const orgs = await prisma.studentOrg.findMany({
    where: user.role === "ADMIN" ? {} : { adviserId: faculty!.id },
    orderBy: { name: "asc" },
    include: {
      events: { where: { status: "PLANNED" }, orderBy: { eventDate: "asc" } },
      _count: { select: { memberships: true } },
    },
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Org Advising</h1>
      <div className="space-y-3">
        {orgs.map((o) => (
          <div key={o.id} className="space-y-2 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Link className="font-medium underline" href={`/orgs/${o.id}`}>{o.name}</Link>
              <Badge variant={o.status === "RECOGNIZED" ? "default" : "secondary"}>{o.status.replace(/_/g, " ")}</Badge>
              <span className="text-muted-foreground">{o._count.memberships} members</span>
              {o.status === "PENDING_RECOGNITION" && <span className="ml-auto"><OrgRecognitionButtons orgId={o.id} /></span>}
            </div>
            {o.events.map((e) => (
              <div key={e.id} className="flex flex-wrap items-center gap-2 border-t pt-2">
                <span>{e.title} ({e.eventDate.toISOString().slice(0, 10)})</span>
                <span className="ml-auto"><OrgEventApproveButtons eventId={e.id} /></span>
              </div>
            ))}
          </div>
        ))}
        {orgs.length === 0 && <p className="text-sm text-muted-foreground">You advise no organizations.</p>}
      </div>
    </section>
  );
}

export default function FacultyAdvisingPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <FacultyAdvisingPageContent />
    </Suspense>
  );
}
