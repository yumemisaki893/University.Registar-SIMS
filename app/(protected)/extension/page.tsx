import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";

async function ExtensionDashboardPageContent() {
  await requireRole("EXTENSION_DIRECTOR", "ADMIN", "DEPARTMENT_HEAD", "FACULTY", "ICT_SENIOR");
  const [active, beneficiaries, activities] = await Promise.all([
    prisma.extensionProgram.count({ where: { status: "ACTIVE" } }).catch(() => 0),
    prisma.extensionBeneficiary.count().catch(() => 0),
    prisma.extensionActivity.count({ where: { status: "COMPLETED" } }).catch(() => 0),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Extension Services Office</h1>
      <div className="grid gap-3 sm:grid-cols-3">
        {[["Active programs", active], ["Beneficiaries registered", beneficiaries], ["Completed activities", activities]].map(([label, value]) => (
          <div key={label as string} className="rounded-md border p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="text-3xl font-semibold">{value}</p></div>
        ))}
      </div>
      <Link className="text-sm underline" href="/extension/programs">View programs →</Link>
    </section>
  );
}

export default function ExtensionDashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ExtensionDashboardPageContent />
    </Suspense>
  );
}
