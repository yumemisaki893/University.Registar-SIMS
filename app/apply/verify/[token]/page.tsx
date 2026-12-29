import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { verifyApplicationToken } from "@/lib/admissions/actions-public";

async function VerifyTokenPageContent({ params }: PageProps<"/apply/verify/[token]">) {
  const { token } = await params;
  const res = await verifyApplicationToken(token);
  if (!res.ok) {
    return (
      <main className="mx-auto max-w-md space-y-3 p-6 py-16 text-center">
        <h1 className="text-xl font-semibold">{res.error.code === "TOKEN_EXPIRED" ? "Link expired" : "Invalid link"}</h1>
        <p className="text-sm text-muted-foreground">{res.error.message}</p>
        <p className="text-sm"><Link className="underline" href="/apply/start">Start a new application</Link></p>
      </main>
    );
  }
  redirect(`/apply/${token}`);
}

export default function VerifyTokenPage(props: Parameters<typeof VerifyTokenPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <VerifyTokenPageContent {...props} />
    </Suspense>
  );
}
