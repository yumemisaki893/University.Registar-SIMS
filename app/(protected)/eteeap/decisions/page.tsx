import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { ConvertForm } from "@/components/continuing/forms";

async function EteeapDecisionsPageContent() {
  await requireRole("CE_ADMINISTRATOR", "ADMIN");
  const decisions = await prisma.eTEEAPDecision.findMany({
    orderBy: { decisionDate: "desc" },
    take: 100,
    include: { application: { select: { id: true, applicantName: true, applicationNumber: true, convertedStudentId: true } } },
  });
  const pending = await prisma.eTEEAPApplication.findMany({
    where: { status: "DECISION_PENDING" },
    take: 50,
    select: { id: true, applicantName: true, applicationNumber: true, targetProgram: true },
  }).catch(() => []);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">ETEEAP Decisions</h1>
      {pending.length > 0 && (
        <div className="space-y-2">
          <h2 className="font-semibold">Awaiting decision</h2>
          {pending.map((a) => (
            <Link key={a.id} href={`/eteeap/applications/${a.id}?tab=Decision`} className="flex flex-wrap gap-2 rounded-md border p-3 text-sm">
              <span className="font-medium">{a.applicantName}</span><Badge variant="outline">{a.applicationNumber}</Badge><span className="text-muted-foreground">{a.targetProgram}</span>
            </Link>
          ))}
        </div>
      )}
      <div className="space-y-3">
        {decisions.map((d) => (
          <div key={d.id} className="space-y-2 rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{d.application.applicantName}</span>
              <Badge variant="outline">{d.application.applicationNumber}</Badge>
              <Badge variant={d.decision === "REJECTED" ? "destructive" : "default"}>{d.decision.replace(/_/g, " ")}</Badge>
              <span className="text-muted-foreground">approved {d.approvedCredits} · remaining {d.remainingCredits} · {d.decisionDate.toISOString().slice(0, 10)}</span>
              {d.officialLetterBlobUrl && <a className="underline" href={d.officialLetterBlobUrl} target="_blank" rel="noreferrer">Decision letter</a>}
            </div>
            <p className="text-muted-foreground">{d.decisionNotes}</p>
            {!d.application.convertedStudentId && d.decision !== "REJECTED" && d.decision !== "DEFERRED" && <ConvertForm applicationId={d.application.id} />}
            {d.application.convertedStudentId && <p className="text-muted-foreground">Converted to Student {d.application.convertedStudentId}.</p>}
          </div>
        ))}
        {decisions.length === 0 && <p className="text-sm text-muted-foreground">No decisions recorded yet.</p>}
      </div>
    </section>
  );
}

export default function EteeapDecisionsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <EteeapDecisionsPageContent />
    </Suspense>
  );
}
