import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { expireOffers } from "@/lib/admissions/offers";

async function AdmissionsOffersPageContent() {
  await requireRole("ADMIN", "ADMISSIONS_OFFICER");
  const rows = await prisma.offer.findMany({
    orderBy: { issuedAt: "desc" },
    take: 100,
    include: { application: { include: { applicant: { select: { firstName: true, lastName: true } } } } },
  });
  async function expireAction() {
    "use server";
    await expireOffers();
  }
  const now = new Date();
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Offers ({rows.length})</h1>
        <form action={expireAction} className="ml-auto">
          <button type="submit" className="inline-flex h-9 items-center rounded-md border px-3 text-sm">Expire past-due offers now</button>
        </form>
      </div>
      <div className="space-y-2">
        {rows.map((o) => {
          const daysLeft = Math.ceil((o.expiresAt.getTime() - now.getTime()) / 86400000);
          const expired = !o.acceptedAt && !o.declinedAt && !o.revokedAt && o.expiresAt < now;
          return (
            <div key={o.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
              <Link className="font-medium underline" href={`/admissions/applications/${o.applicationId}?tab=Offer`}>{o.offerNumber}</Link>
              <span>{o.application.applicant.lastName}, {o.application.applicant.firstName}</span>
              <span className="text-muted-foreground">{o.application.program}</span>
              {o.acceptedAt && <Badge>accepted</Badge>}
              {o.declinedAt && <Badge variant="secondary">declined</Badge>}
              {o.revokedAt && <Badge variant="destructive">revoked</Badge>}
              {expired && <Badge variant="destructive">expired</Badge>}
              {!o.acceptedAt && !o.declinedAt && !o.revokedAt && !expired && <Badge variant={daysLeft <= 7 ? "destructive" : "outline"}>{daysLeft}d left</Badge>}
              <span className="ml-auto text-xs text-muted-foreground">issued {o.issuedAt.toISOString().slice(0, 10)} · expires {o.expiresAt.toISOString().slice(0, 10)}</span>
            </div>
          );
        })}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No offers yet.</p>}
      </div>
    </section>
  );
}

export default function AdmissionsOffersPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AdmissionsOffersPageContent />
    </Suspense>
  );
}
