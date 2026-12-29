import { Suspense } from "react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ComplianceControlForm, EvidencePackButton, LinkEvidenceForm } from "@/components/enterprise/forms";

async function ComplianceControlPageContent({ params }: PageProps<"/compliance/[controlId]">) {
  await requireRole("ADMIN", "ICT_ADMIN", "ICT_SENIOR");
  const { controlId } = await params;
  const control = await prisma.complianceControl.findUnique({
    where: { id: controlId },
    include: { evidenceLinks: true },
  }).catch(() => null);
  if (!control) return <p className="text-sm text-destructive">Control not found.</p>;
  const evidence = (control.evidenceBlobUrlsJson as string[] | null) ?? [];
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">{control.frameworkCode} {control.controlId}</h1>
        <Badge>{control.implementationStatus.replace(/_/g, " ")}</Badge>
        <EvidencePackButton controlId={control.id} />
      </div>
      <p className="text-sm"><strong>{control.title}</strong> · {control.category}</p>
      <p className="text-sm text-muted-foreground">{control.description}</p>
      <ComplianceControlForm controlId={control.id} status={control.implementationStatus} notes={control.notes} />
      <div className="space-y-1">
        <h2 className="font-semibold">Linked system artifacts</h2>
        {control.evidenceLinks.map((l) => (
          <p key={l.id} className="text-sm"><Badge variant="outline">{l.artifactType}</Badge> {l.artifactRef}{l.description ? <span className="text-muted-foreground"> — {l.description}</span> : ""}</p>
        ))}
        {control.evidenceLinks.length === 0 && <p className="text-sm text-muted-foreground">None linked yet.</p>}
        <LinkEvidenceForm controlId={control.id} />
      </div>
      <div className="space-y-1">
        <h2 className="font-semibold">Evidence files</h2>
        {evidence.map((url, i) => <p key={i} className="text-sm"><a className="underline" href={url} target="_blank" rel="noreferrer">{url}</a></p>)}
        {evidence.length === 0 && <p className="text-sm text-muted-foreground">No evidence uploaded yet (the generated evidence pack will appear here).</p>}
      </div>
      <p className="text-xs text-muted-foreground">Last reviewed: {control.lastReviewedAt?.toISOString().slice(0, 10) ?? "never"} · Next review: {control.nextReviewAt?.toISOString().slice(0, 10) ?? "—"}</p>
    </section>
  );
}

export default function ComplianceControlPage(props: Parameters<typeof ComplianceControlPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <ComplianceControlPageContent {...props} />
    </Suspense>
  );
}
