import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { IssueCredentialForm } from "@/components/phase13/forms";

async function IssuedCredentialsPageContent() {
  await requireRole("ADMIN", "REGISTRAR");
  const [rows, definitions, students] = await Promise.all([
    prisma.issuedCredential.findMany({
      orderBy: { issuanceDate: "desc" }, take: 100,
      include: {
        credentialDefinition: { select: { code: true, name: true } },
        student: { select: { studentId: true, lastName: true, firstName: true } },
      },
    }).catch(() => []),
    prisma.credentialDefinition.findMany({ where: { isActive: true }, select: { id: true, code: true, name: true } }).catch(() => []),
    prisma.student.findMany({ where: { softDeleted: false }, orderBy: { lastName: "asc" }, take: 200, select: { id: true, studentId: true, firstName: true, lastName: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Issued Credentials</h1>
      <IssueCredentialForm
        definitions={definitions.map((d) => ({ id: d.id, label: `${d.code} — ${d.name}` }))}
        students={students.map((s) => ({ id: s.id, label: `${s.lastName}, ${s.firstName} (${s.studentId})` }))}
      />
      <div className="space-y-2">
        {rows.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-sm">
            <Link className="font-medium underline" href={`/credentials/issued/${c.id}`}>{c.credentialDefinition.name}</Link>
            <span>{c.student.lastName}, {c.student.firstName} ({c.student.studentId})</span>
            <Badge variant="outline">{c.credentialDefinition.code}</Badge>
            <Badge variant={c.revokedAt ? "destructive" : "default"}>{c.revokedAt ? "revoked" : "valid"}</Badge>
            <span className="text-xs text-muted-foreground">{c.issuanceDate.toISOString().slice(0, 10)}</span>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No credentials issued yet.</p>}
      </div>
    </section>
  );
}

export default function IssuedCredentialsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IssuedCredentialsPageContent />
    </Suspense>
  );
}
