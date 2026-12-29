import { Suspense } from "react";
import { StepUpForm } from "@/components/enterprise/forms";

async function StepUpPageContent({ params }: PageProps<"/account/step-up/[challengeId]">) {
  const { challengeId } = await params;
  return (
    <main className="mx-auto max-w-md space-y-4 p-4 py-10">
      <h1 className="text-2xl font-semibold">Verification required</h1>
      <StepUpForm challengeId={challengeId} />
    </main>
  );
}

export default function StepUpPage(props: Parameters<typeof StepUpPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <StepUpPageContent {...props} />
    </Suspense>
  );
}
