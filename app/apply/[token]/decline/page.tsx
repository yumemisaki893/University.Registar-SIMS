import { Suspense } from "react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getApplicantByToken } from "@/lib/admissions/session";
import { OfferResponseActions } from "@/components/admissions/applicant-forms";

async function DeclineOfferPageContent({ params }: PageProps<"/apply/[token]/decline">) {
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
      <h1 className="text-2xl font-semibold">Decline your offer</h1>
      {!app?.offer ? (
        <p className="text-sm text-muted-foreground">No offer has been issued for your application yet.</p>
      ) : app.offer.declinedAt ? (
        <p className="text-sm text-muted-foreground">You have already declined this offer. We wish you well.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Declining releases your slot to the waitlist. You will be asked for a reason — it helps us improve, and you may reapply next cycle.
          </p>
          <OfferResponseActions token={token} applicationId={app.id} expired={app.offer.expiresAt < new Date()} />
        </>
      )}
      <p className="text-sm"><Link className="underline" href={`/apply/${token}?tab=Decision`}>Back to portal</Link></p>
    </main>
  );
}

export default function DeclineOfferPage(props: Parameters<typeof DeclineOfferPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <DeclineOfferPageContent {...props} />
    </Suspense>
  );
}
