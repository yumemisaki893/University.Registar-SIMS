import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { SignaturePolicyForm } from "@/components/enterprise/forms";

async function SignaturePoliciesPageContent() {
  await requireRole("ADMIN");
  const policies = await prisma.signaturePolicy.findMany({ orderBy: { documentKind: "asc" } }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Signature Policies</h1>
      <p className="text-sm text-muted-foreground">Threshold policies apply per DocumentKind. Seeded DIPLOMA (3-of-5) and TRANSCRIPT_OF_RECORDS (2-of-3) ship inactive — activate deliberately. There is no override flag; changing a threshold is a new policy row with an audit trail.</p>
      <SignaturePolicyForm />
      <div className="space-y-1">
        {policies.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{p.documentKind.replace(/_/g, " ")}</span>
            <Badge>{p.requiredSigners} of {p.totalSignerSlots}</Badge>
            <Badge variant={p.isActive ? "default" : "secondary"}>{p.isActive ? "ACTIVE" : "INACTIVE"}</Badge>
            <span className="text-muted-foreground">roles: {JSON.stringify(p.eligibleSignerRolesJson)}{p.requireDistinctDepartments ? " · distinct departments" : ""}{p.requireDistinctCampuses ? " · distinct campuses" : ""}</span>
          </div>
        ))}
        {policies.length === 0 && <p className="text-sm text-muted-foreground">No policies.</p>}
      </div>
    </section>
  );
}

export default function SignaturePoliciesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <SignaturePoliciesPageContent />
    </Suspense>
  );
}
