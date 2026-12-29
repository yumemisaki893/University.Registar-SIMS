import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { IncentiveReviewButtons } from "@/components/research/forms2";

async function PublicationIncentivesAdminPageContent() {
  await requireRole("RESEARCH_DIRECTOR", "ADMIN", "FINANCE", "ICT_SENIOR");
  const items = await prisma.publicationIncentive.findMany({ orderBy: { createdAt: "desc" }, take: 100, include: { faculty: { select: { firstName: true, lastName: true } } } }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Publication Incentives</h1>
      <div className="space-y-2">
        {items.map((i) => (
          <div key={i.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{i.title}</span>
            <Badge>{String(i.status).replace(/_/g, " ")}</Badge>
            <span className="text-muted-foreground">{i.faculty.lastName} · {i.venue}{i.indexingBody ? ` · ${i.indexingBody}` : ""}{i.quartile ? ` ${i.quartile}` : ""}{i.incentiveAmount ? ` · ₱${Number(i.incentiveAmount).toLocaleString()}` : ""}{i.paymentReference ? ` · ref ${i.paymentReference}` : ""}</span>
            <IncentiveReviewButtons id={i.id} />
          </div>
        ))}
        {items.length === 0 && <p className="text-sm text-muted-foreground">No incentive claims yet.</p>}
      </div>
    </section>
  );
}

export default function PublicationIncentivesAdminPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <PublicationIncentivesAdminPageContent />
    </Suspense>
  );
}
