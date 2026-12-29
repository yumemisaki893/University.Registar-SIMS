import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { CommercializationActions, CommercializationForm, IpApplicationActions, IpApplicationForm, IpDisclosureActions } from "@/components/research/forms2";

async function IpDisclosureDetailPageContent({ params }: PageProps<"/research/ip/disclosures/[id]">) {
  await requireRole("TECHNOLOGY_TRANSFER_OFFICER", "ADMIN", "RESEARCH_DIRECTOR", "FACULTY");
  const { id } = await params;
  const d = await prisma.iPDisclosure.findUnique({ where: { id }, include: { applications: { include: { commercializations: true } } } }).catch(() => null);
  if (!d) return <p className="text-sm text-destructive">Disclosure not found.</p>;
  const inventors = d.inventorsJson as Array<{ name: string; contributionPercent: number }>;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{d.title}</h1>
        <Badge variant="outline">{d.disclosureNumber}</Badge>
        <Badge>{String(d.status).replace(/_/g, " ")}</Badge>
      </div>
      <div className="rounded-md border p-4 text-sm">
        <p>{d.description}</p>
        <p><strong>Inventors:</strong> {inventors.map((i) => `${i.name} (${i.contributionPercent}%)`).join(", ")}</p>
        <p><strong>TTC:</strong> commercial potential {String(d.commercialPotential).replace(/_/g, " ")} · strategy {String(d.protectionStrategy).replace(/_/g, " ")}{d.ttcNotes ? ` · ${d.ttcNotes}` : ""}</p>
        <p><a className="underline" href={d.disclosureBlobUrl} target="_blank" rel="noreferrer">Disclosure document</a></p>
      </div>
      <IpDisclosureActions disclosureId={d.id} status={String(d.status)} />
      <h2 className="font-semibold">Applications</h2>
      <IpApplicationForm disclosureId={d.id} />
      <div className="space-y-3">
        {d.applications.map((a) => (
          <div key={a.id} className="space-y-2 rounded-md border p-3 text-sm">
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{String(a.applicationType).replace(/_/g, " ")}</span>
              <Badge>{String(a.status).replace(/_/g, " ")}</Badge>
              <span className="text-muted-foreground">{a.applicationNumber ?? "no number"} · {a.jurisdiction} · cost ₱{Number(a.costToDate).toLocaleString()}{a.renewalDueAt ? ` · renewal ${a.renewalDueAt.toISOString().slice(0, 10)}` : ""}{a.nextActionDueAt ? ` · action ${a.nextActionDueAt.toISOString().slice(0, 10)}` : ""}</span>
            </p>
            <IpApplicationActions applicationId={a.id} />
            <CommercializationForm applicationId={a.id} />
            {a.commercializations.map((c) => (
              <div key={c.id} className="space-y-1 rounded-md border border-dashed p-2">
                <p><span className="font-medium">{c.licenseeName}</span> <Badge variant="secondary">{String(c.status).replace(/_/g, " ")}</Badge> <span className="text-muted-foreground">revenue ₱{Number(c.totalRevenueToDate).toLocaleString()} · institution {Number(c.institutionSharePercent)}% (₱{Number(c.institutionShareAmount).toLocaleString()}) · inventors {Number(c.inventorsSharePercent)}% (₱{Number(c.inventorsShareAmount).toLocaleString()}){c.sharesDistributed ? " · distributed" : ""}</span></p>
                <CommercializationActions id={c.id} />
              </div>
            ))}
          </div>
        ))}
        {d.applications.length === 0 && <p className="text-sm text-muted-foreground">No applications yet.</p>}
      </div>
    </section>
  );
}

export default function IpDisclosureDetailPage(props: Parameters<typeof IpDisclosureDetailPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IpDisclosureDetailPageContent {...props} />
    </Suspense>
  );
}
