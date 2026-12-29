import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { ApiClientsManager } from "@/components/admin/api-clients-manager";

async function ApiClientsPageContent() {
  await requireRole("ADMIN");
  const rows = await prisma.apiClient.findMany({ orderBy: { createdAt: "desc" } });
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">API Clients (Partner Integrations)</h1>
      <ApiClientsManager
        clients={rows.map((c) => ({
          id: c.id,
          clientId: c.clientId,
          name: c.name,
          ownerOrg: c.ownerOrg,
          isActive: c.isActive,
          rateLimitPerMin: c.rateLimitPerMin,
          scopes: (c.scopesJson as string[]) ?? [],
          createdAt: c.createdAt.toISOString(),
        }))}
      />
    </section>
  );
}

export default function ApiClientsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ApiClientsPageContent />
    </Suspense>
  );
}
