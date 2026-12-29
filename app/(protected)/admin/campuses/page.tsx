import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { CampusManager } from "@/components/campus/campus-manager";
import { getActiveCampus } from "@/lib/campus/scope";

async function CampusesPageContent() {
  await requireRole("ADMIN");
  const [rows, activeId] = await Promise.all([
    prisma.institutionCampus.findMany({ orderBy: [{ isMain: "desc" }, { code: "asc" }] }),
    getActiveCampus().catch(() => null),
  ]);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Campuses</h1>
      <p className="text-sm text-muted-foreground">Active campus: <span className="font-medium">{rows.find((c) => c.id === activeId)?.code ?? "—"}</span>. Student lists filter by the active campus; switch any time from the header.</p>
      <CampusManager campuses={rows.map((c) => ({ id: c.id, code: c.code, name: c.name, region: c.region, isMain: c.isMain, isActive: c.isActive }))} />
    </section>
  );
}

export default function CampusesPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <CampusesPageContent />
    </Suspense>
  );
}
