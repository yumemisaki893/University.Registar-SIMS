import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { PRCLicenseForm } from "@/components/continuing/forms";
import { resolveMyCEStudent } from "@/lib/continuing/students";

async function MyCEProfilePageContent() {
  await requireRole("STUDENT", "CE_ADMINISTRATOR", "PRC_LIAISON", "ADMIN");
  const ce = await resolveMyCEStudent().catch(() => null);
  if (!ce) return <p className="text-sm text-muted-foreground">No CE student record linked to your account.</p>;
  const row = await prisma.continuingEducationStudent.findUniqueOrThrow({ where: { id: ce.id } });
  return (
    <section className="space-y-3">
      <h1 className="text-2xl font-semibold">My CE Profile</h1>
      <div className="space-y-1 rounded-md border p-4 text-sm">
        <p><strong>{row.lastName}, {row.firstName}</strong> ({row.ceStudentNumber})</p>
        <p className="text-muted-foreground">{row.email} · {row.phone ?? "—"}</p>
        <p className="text-muted-foreground">{row.employer ?? "—"}{row.jobTitle ? ` · ${row.jobTitle}` : ""}</p>
        <p className="text-muted-foreground">
          PRC license: {row.prcLicenseType ?? "—"} {row.prcLicenseNumber ?? "—"}
          {row.prcLicenseExpiresAt ? ` (expires ${row.prcLicenseExpiresAt.toISOString().slice(0, 10)})` : ""}
        </p>
      </div>
      <PRCLicenseForm ceStudentId={row.id} />
    </section>
  );
}

export default function MyCEProfilePage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyCEProfilePageContent />
    </Suspense>
  );
}
