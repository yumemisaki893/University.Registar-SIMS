import { Suspense } from "react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getApplicantByToken } from "@/lib/admissions/session";
import { OfferResponseActions } from "@/components/admissions/applicant-forms";
import { Badge } from "@/components/ui/badge";

async function AcceptOfferPageContent({ params }: PageProps<"/apply/[token]/accept">) {
  const { token } = await params;
  const applicant = await getApplicantByToken(token);
  if (!applicant) return <main className="mx-auto max-w-md p-6 py-16 text-center text-sm">Invalid link. <Link className="underline" href="/apply/start">Start over</Link></main>;
  const app = await prisma.application.findFirst({
    where: { applicantId: applicant.id },
    include: { offer: true },
    orderBy: { createdAt: "desc" },
  });
  return (
    <main className="mx-auto max-w-lg space-y-4 p-6 py-12">
      <h1 className="text-2xl font-semibold">Accept your offer</h1>
      {!app?.offer ? (
        <p className="text-sm text-muted-foreground">No offer has been issued for your application yet.</p>
      ) : app.offer.acceptedAt ? (
        <p className="text-sm"><Badge>Offer accepted</Badge> <span className="text-muted-foreground">Your reservation is confirmed — see the Decision tab for your reservation slip.</span></p>
      ) : (
        <>
          <div className="rounded-md border p-4 text-sm">
            <p>Offer <span className="font-medium">{app.offer.offerNumber}</span> for {app.program}</p>
            <p className="text-muted-foreground">Expires {app.offer.expiresAt.toISOString().slice(0, 10)}{app.offer.reservationFeeAmount ? ` · Reservation fee PHP ${app.offer.reservationFeeAmount.toFixed(2)} must be settled to accept.` : ""}</p>
            {app.offer.acceptanceFormBlobUrl && <p className="mt-1"><a className="underline" href={app.offer.acceptanceFormBlobUrl}>Download the acceptance form</a> (sign and keep for enrollment).</p>}
          </div>
          <OfferResponseActions token={token} applicationId={app.id} expired={app.offer.expiresAt < new Date()} />
        </>
      )}
      <p className="text-sm"><Link className="underline" href={`/apply/${token}?tab=Decision`}>Back to portal</Link></p>
    </main>
  );
}

export default function AcceptOfferPage(props: Parameters<typeof AcceptOfferPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AcceptOfferPageContent {...props} />
    </Suspense>
  );
}
