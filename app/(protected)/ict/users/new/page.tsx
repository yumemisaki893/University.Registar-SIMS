import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { CreateUserForm } from "@/components/governance/forms";

async function IctNewUserPageContent() {
  await requireRole("ICT_ADMIN", "ADMIN");
  const [departments, campuses] = await Promise.all([
    prisma.department.findMany({ orderBy: { name: "asc" }, select: { id: true, code: true, name: true } }).catch(() => []),
    prisma.institutionCampus.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Create account</h1>
      <p className="text-sm text-muted-foreground">ICT_ADMIN is technical, not academic: it cannot approve grades, read medical records, sign documents, or issue credentials. ADMIN/REGISTRAR_DIRECTOR/ICT_SENIOR grants by ICT_ADMIN go through PENDING_APPROVAL (see Roles).</p>
      <CreateUserForm departments={departments} campuses={campuses} />
    </section>
  );
}

export default function IctNewUserPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IctNewUserPageContent />
    </Suspense>
  );
}
