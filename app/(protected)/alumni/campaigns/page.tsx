import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { DonationForm, GivingCampaignForm, SendAcknowledgmentButton } from "@/components/phase13/forms";

async function AlumniCampaignsPageContent() {
  await requireRole("ADMIN", "ALUMNI_RELATIONS_OFFICER", "REGISTRAR");
  const [campaigns, donations] = await Promise.all([
    prisma.givingCampaign.findMany({ orderBy: { startDate: "desc" } }).catch(() => []),
    prisma.donation.findMany({ orderBy: { paymentDate: "desc" }, take: 50 }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Giving Campaigns & Donations</h1>
      <GivingCampaignForm />
      <DonationForm campaigns={campaigns.map((c) => ({ id: c.id, label: `${c.code} — ${c.name}` }))} />
      <div className="space-y-2">
        {campaigns.map((c) => {
          const pct = Number(c.goalAmount) > 0 ? Math.round((Number(c.raisedAmount) / Number(c.goalAmount)) * 100) : 0;
          return (
            <div key={c.id} className="rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-medium">{c.code}</span>
                <span>{c.name}</span>
                <Badge>{c.status}</Badge>
                <span className="ml-auto text-muted-foreground">₱{Number(c.raisedAmount).toLocaleString()} / ₱{Number(c.goalAmount).toLocaleString()} ({pct}%)</span>
              </div>
              <div className="mt-2 h-2.5 rounded bg-muted" role="progressbar" aria-valuenow={Math.min(100, pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`Campaign progress ${c.code}`}>
                <div className="h-full rounded bg-primary" style={{ width: `${Math.min(100, pct)}%` }} />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{c.purpose}</p>
            </div>
          );
        })}
      </div>
      <div className="space-y-2">
        <h2 className="font-semibold">Recent donations</h2>
        {donations.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <span className="font-medium">{d.isAnonymous ? "Anonymous" : d.donorName}</span>
            <Badge variant="outline">₱{Number(d.amount).toFixed(2)}</Badge>
            <span className="text-muted-foreground">{d.paymentMethod} · {d.paymentDate.toISOString().slice(0, 10)}{d.taxReceiptNumber ? ` · ${d.taxReceiptNumber}` : ""}</span>
            {d.receiptBlobUrl && <a className="underline" href={d.receiptBlobUrl}>Receipt</a>}
            {!d.acknowledgmentSentAt && <span className="ml-auto"><SendAcknowledgmentButton donationId={d.id} /></span>}
            {d.acknowledgmentSentAt && <Badge>thanked</Badge>}
          </div>
        ))}
        {donations.length === 0 && <p className="text-sm text-muted-foreground">No donations yet.</p>}
      </div>
    </section>
  );
}

export default function AlumniCampaignsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AlumniCampaignsPageContent />
    </Suspense>
  );
}
