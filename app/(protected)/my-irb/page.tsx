import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { EthicsApplicationForm } from "@/components/research/forms2";

async function MyIrbPageContent() {
  const actor = await requireUser();
  const [apps, projects] = await Promise.all([
    prisma.ethicsReviewApplication.findMany({ where: { submittedById: actor.id }, orderBy: { submittedAt: "desc" }, take: 100 }).catch(() => []),
    prisma.researchProject.findMany({ orderBy: { title: "asc" }, take: 100, select: { id: true, title: true, code: true } }).catch(() => []),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">My IRB Applications</h1>
      <EthicsApplicationForm projects={projects.map((p) => ({ id: p.id, label: `${p.code} — ${p.title}` }))} />
      <div className="space-y-2">
        {apps.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{a.title}</span>
            <Badge variant="outline">{a.protocolNumber}</Badge>
            <Badge>{String(a.status).replace(/_/g, " ")}</Badge>
            <span className="text-muted-foreground">{a.submittedAt.toISOString().slice(0, 10)}{a.conditions ? ` · ${a.conditions}` : ""}</span>
            <Link className="underline" href={`/my-irb/${a.id}`}>Details &amp; amendments</Link>
          </div>
        ))}
        {apps.length === 0 && <p className="text-sm text-muted-foreground">No applications yet.</p>}
      </div>
    </section>
  );
}

export default function MyIrbPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyIrbPageContent />
    </Suspense>
  );
}
