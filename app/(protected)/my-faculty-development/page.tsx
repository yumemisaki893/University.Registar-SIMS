import { Suspense } from "react";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { DevelopmentGrantForm, PublicationIncentiveForm } from "@/components/research/forms2";

async function MyFacultyDevelopmentPageContent() {
  const actor = await requireUser();
  const faculty = await prisma.faculty.findFirst({ where: { userId: actor.id }, select: { id: true } }).catch(() => null);
  if (!faculty) return <p className="text-sm text-destructive">No faculty record linked to your account.</p>;
  const [grants, incentives] = await Promise.all([
    prisma.facultyDevelopmentGrant.findMany({ where: { facultyId: faculty.id }, orderBy: { createdAt: "desc" } }).catch(() => []),
    prisma.publicationIncentive.findMany({ where: { facultyId: faculty.id }, orderBy: { createdAt: "desc" } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">My Faculty Development</h1>
      <DevelopmentGrantForm facultyId={faculty.id} />
      <div className="space-y-1 text-sm">
        {grants.map((g) => <p key={g.id} className="rounded-md border p-2">{g.title} <Badge>{String(g.status).replace(/_/g, " ")}</Badge></p>)}
      </div>
      <PublicationIncentiveForm facultyId={faculty.id} />
      <div className="space-y-1 text-sm">
        {incentives.map((i) => <p key={i.id} className="rounded-md border p-2">{i.title} <Badge>{String(i.status).replace(/_/g, " ")}</Badge>{i.incentiveAmount ? <span> ₱{Number(i.incentiveAmount).toLocaleString()}</span> : null}</p>)}
      </div>
    </section>
  );
}

export default function MyFacultyDevelopmentPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyFacultyDevelopmentPageContent />
    </Suspense>
  );
}
