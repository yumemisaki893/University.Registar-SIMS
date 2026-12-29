import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { prepareConversion } from "@/lib/admissions/conversion";
import { ConvertActions } from "@/components/admissions/officer-forms";

async function AdmissionsConversionPageContent() {
  const user = await requireRole("ADMIN", "ADMISSIONS_OFFICER", "REGISTRAR");
  const rows = await prisma.application.findMany({
    where: { status: "OFFER_ACCEPTED" },
    orderBy: { submittedAt: "asc" },
    take: 50,
    include: { applicant: { select: { firstName: true, lastName: true, lrn: true } }, cycle: { select: { code: true } } },
  });
  const approvals = user.role === "REGISTRAR"
    ? await prisma.conversionApproval.findMany({ where: { status: "PENDING" }, include: { application: { include: { applicant: { select: { firstName: true, lastName: true } } } } } })
    : [];
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">Conversion Queue ({rows.length})</h1>
      {user.role === "REGISTRAR" && approvals.length > 0 && (
        <div className="space-y-2 rounded-md border border-destructive/40 p-3">
          <p className="font-medium">Pending co-signature approvals</p>
          {approvals.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span>{a.application.applicant.lastName}, {a.application.applicant.firstName}</span>
              <span className="text-muted-foreground">requested by {a.requestedById.slice(0, 8)}…</span>
              <form action={async () => { "use server"; const { approveConversion } = await import("@/lib/admissions/conversion"); await approveConversion(a.id, true); }} className="ml-auto">
                <button type="submit" className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground">Approve & convert</button>
              </form>
              <form action={async () => { "use server"; const { approveConversion } = await import("@/lib/admissions/conversion"); await approveConversion(a.id, false); }}>
                <button type="submit" className="inline-flex h-8 items-center rounded-md border px-3 text-xs">Reject</button>
              </form>
            </div>
          ))}
        </div>
      )}
      <div className="space-y-3">
        {rows.map((r) => (
          <div key={r.id} className="space-y-2 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Link className="font-medium underline" href={`/admissions/applications/${r.id}?tab=Conversion`}>{r.applicationNumber}</Link>
              <span>{r.applicant.lastName}, {r.applicant.firstName}</span>
              <Badge variant="outline">{r.program} · {r.cycle.code}</Badge>
              {r.applicant.lrn ? <Badge>LRN present</Badge> : <Badge variant="destructive">LRN missing — override needed</Badge>}
            </div>
            <PreparePreview applicationId={r.id} />
            <ConvertActions applicationId={r.id} />
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No accepted offers awaiting conversion.</p>}
      </div>
    </section>
  );
}

async function PreparePreview({ applicationId }: { applicationId: string }) {
  const p = await prepareConversion(applicationId).catch(() => null);
  if (!p) return null;
  return (
    <p className="text-xs text-muted-foreground">
      Prepare: {p.firstName} {p.lastName} ({p.email}) · {p.program} Y{p.yearLevel} · curriculum {p.curriculumVersion} · status {p.status} · LRN {p.lrn ?? "—"}
    </p>
  );
}

export default function AdmissionsConversionPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AdmissionsConversionPageContent />
    </Suspense>
  );
}
