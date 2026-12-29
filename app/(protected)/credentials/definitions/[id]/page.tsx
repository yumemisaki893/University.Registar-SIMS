import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { IssueCredentialForm } from "@/components/phase13/forms";

async function CredentialDefinitionDetailPageContent({ params }: PageProps<"/credentials/definitions/[id]">) {
  await requireRole("ADMIN", "REGISTRAR");
  const { id } = await params;
  const def = await prisma.credentialDefinition.findUnique({
    where: { id },
    include: { issuedCredentials: { orderBy: { issuanceDate: "desc" }, take: 50, include: { student: { select: { studentId: true, lastName: true } } } } },
  });
  if (!def) return <p className="text-sm text-destructive">Definition not found.</p>;
  const students = await prisma.student.findMany({ where: { softDeleted: false }, orderBy: { lastName: "asc" }, take: 200, select: { id: true, studentId: true, firstName: true, lastName: true } }).catch(() => []);
  const stacksInto = (def.stackableIntoJson as string[] | null) ?? [];
  const stackedFrom = await prisma.credentialDefinition.findMany({
    where: { isActive: true },
  }).catch(() => []);
  const prerequisites = stackedFrom.filter((d) => ((d.stackableIntoJson as string[] | null) ?? []).includes(def.id));
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{def.name}</h1>
        <span className="font-mono text-sm">{def.code}</span>
        <Badge variant="outline">{def.credentialType}</Badge>
        <Badge variant={def.isActive ? "default" : "secondary"}>{def.isActive ? "active" : "inactive"}</Badge>
      </div>
      <p className="text-sm text-muted-foreground">{def.description}</p>
      <div className="rounded-md border p-3 text-sm">
        <p className="font-medium">Criteria</p>
        {(def.criteriaJson as { criterion: string }[]).map((c, i) => <p key={i}>• {c.criterion}</p>)}
        {stacksInto.length > 0 && <p className="mt-1 text-muted-foreground">Stacks into: {stacksInto.join(", ")}</p>}
        {prerequisites.length > 0 && <p className="text-muted-foreground">Prerequisites: {prerequisites.map((p) => p.code).join(", ")}</p>}
      </div>
      <IssueCredentialForm
        definitions={[{ id: def.id, label: `${def.code} — ${def.name}` }]}
        students={students.map((s) => ({ id: s.id, label: `${s.lastName}, ${s.firstName} (${s.studentId})` }))}
      />
      <div className="space-y-2">
        <h2 className="font-semibold">Issued ({def.issuedCredentials.length})</h2>
        {def.issuedCredentials.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <Link className="underline" href={`/credentials/issued/${c.id}`}>{c.student.lastName} ({c.student.studentId})</Link>
            <Badge variant={c.revokedAt ? "destructive" : "default"}>{c.revokedAt ? "revoked" : "valid"}</Badge>
            <span className="text-muted-foreground">{c.issuanceDate.toISOString().slice(0, 10)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function CredentialDefinitionDetailPage(props: Parameters<typeof CredentialDefinitionDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CredentialDefinitionDetailPageContent {...props} />
    </Suspense>
  );
}
