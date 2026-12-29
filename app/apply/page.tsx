import { Suspense } from "react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Apply — University Registrar" };

async function ApplyLandingPageContent() {
  const cycles = await prisma.applicationCycle.findMany({
    where: { isActive: true },
    orderBy: { opensAt: "desc" },
    include: { _count: { select: { applications: true } } },
  }).catch(() => []);
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6 py-12">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold">Admissions Portal</h1>
        <p className="text-muted-foreground">
          Apply for admission, upload your requirements, track your entrance exam and interview,
          and respond to your offer — all in one secure portal.
        </p>
      </div>
      <div className="space-y-3">
        {cycles.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-3 rounded-md border p-4">
            <div>
              <p className="font-medium">{c.label}</p>
              <p className="text-sm text-muted-foreground">
                {c.code} · Applications {c.opensAt.toISOString().slice(0, 10)} → {c.closesAt.toISOString().slice(0, 10)}
                {c.applicationFeeWaived || !c.applicationFeeAmount ? " · No application fee" : ` · Fee PHP ${c.applicationFeeAmount.toFixed(2)}`}
              </p>
            </div>
            <Button asChild className="ml-auto"><Link href="/apply/start">Start application</Link></Button>
          </div>
        ))}
        {cycles.length === 0 && <p className="text-sm text-muted-foreground">No admission cycles are currently open. Please check back soon.</p>}
      </div>
      <p className="text-sm text-muted-foreground">
        Already started? Use the secure link from your email to continue your application.
      </p>
    </main>
  );
}

export default function ApplyLandingPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ApplyLandingPageContent />
    </Suspense>
  );
}
