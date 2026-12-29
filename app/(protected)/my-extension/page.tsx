import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";

async function MyExtensionPageContent() {
  const actor = await requireUser();
  const faculty = await prisma.faculty.findFirst({ where: { userId: actor.id }, select: { id: true } }).catch(() => null);
  const programs = faculty ? await prisma.extensionProgram.findMany({ where: { leadFacultyId: faculty.id }, orderBy: { createdAt: "desc" } }).catch(() => []) : [];
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">My Extension Programs</h1>
      <div className="space-y-2">
        {programs.map((p) => (
          <Link key={p.id} href={`/extension/programs/${p.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{p.name}</span><Badge variant="outline">{p.code}</Badge><Badge>{String(p.status).replace(/_/g, " ")}</Badge>
          </Link>
        ))}
        {programs.length === 0 && <p className="text-sm text-muted-foreground">No programs assigned to you as lead faculty.</p>}
      </div>
    </section>
  );
}

export default function MyExtensionPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyExtensionPageContent />
    </Suspense>
  );
}
