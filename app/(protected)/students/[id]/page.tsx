import Link from "next/link";
import { Check } from "lucide-react";
import { Suspense } from "react";
import { getStudent } from "@/lib/sis/actions";
import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PhotoUpload } from "@/components/sis/photo-upload";
import { ExportDataButton, RequestCorrectionButton } from "@/components/sis/privacy-actions";
import { ForbiddenBoundary } from "@/components/layout/forbidden";

const TABS = [
  { key: "profile", label: "Profile" },
  { key: "enrollment", label: "Enrollment" },
  { key: "ids", label: "IDs" },
  { key: "holds", label: "Holds" },
  { key: "transfer", label: "Transfer Credits" },
  { key: "audit", label: "Audit" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b py-2 text-sm last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{value ?? "—"}</dd>
    </div>
  );
}

import { getStudentEnrollments } from "@/lib/enrollment/actions";
import { computeOutcomeAttainment } from "@/lib/obe/attainment";
import { TranscriptButton } from "@/components/enrollment/transcript-button";
import { gradePassed } from "@/lib/enrollment/conflicts";

async function EnrollmentTab({ studentRecordId }: { studentRecordId: string }) {
  const [result, attainment] = await Promise.all([
    getStudentEnrollments(studentRecordId),
    computeOutcomeAttainment(studentRecordId),
  ]);
  if (!result.ok) return <ForbiddenBoundary forbidden={result.error.code === "FORBIDDEN"} error={new Error(result.error.message)} />;
  const rows = result.data as {
    id: string; grade: string | null; status: string;
    term: { code: string; label: string };
    section: { subject: { code: string; title: string; units: number; outcomeMappingsJson: unknown } };
  }[];
  const byTerm = new Map<string, typeof rows>();
  for (const r of rows) byTerm.set(r.term.code, [...(byTerm.get(r.term.code) ?? []), r]);
  const mappedPos = new Map<string, string[]>();
  for (const a of attainment) mappedPos.set(a.programOutcome.code, a.contributingCourses.map((c) => c.subjectCode));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Grouped by term. OBE chips show program outcomes this course maps to.</p>
        <TranscriptButton studentId={studentRecordId} />
      </div>
      {rows.length === 0 && <p className="text-sm text-muted-foreground">No enrollments yet.</p>}
      {[...byTerm.entries()].map(([termCode, termRows]) => (
        <div key={termCode} className="space-y-2">
          <h3 className="font-semibold">{termCode}</h3>
          <div className="overflow-auto rounded-md border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="p-2">Course</th><th className="p-2">Units</th><th className="p-2">Grade</th><th className="p-2">Status</th><th className="p-2">OBE mapping</th>
                </tr>
              </thead>
              <tbody>
                {termRows.map((r) => {
                  const mappings = (Array.isArray(r.section.subject.outcomeMappingsJson) ? r.section.subject.outcomeMappingsJson : []) as { courseOutcome: string; programOutcomes: string[] }[];
                  const pos = [...new Set(mappings.flatMap((m) => m.programOutcomes))];
                  const attained = r.status === "COMPLETED" && gradePassed(r.grade);
                  return (
                    <tr key={r.id} className="border-b last:border-0">
                      <td className="p-2">{r.section.subject.code} — {r.section.subject.title}</td>
                      <td className="p-2">{r.section.subject.units}</td>
                      <td className="p-2">{r.grade ?? "—"}</td>
                      <td className="p-2"><Badge variant="outline">{r.status}</Badge></td>
                      <td className="p-2">
                        <span className="flex flex-wrap gap-1" title="Program outcomes this course contributes to (Subject outcomeMappingsJson). Attained when the course is COMPLETED with a passing grade.">
                          {pos.length === 0 ? (
                            <span className="text-xs text-muted-foreground">unmapped</span>
                          ) : (
                            pos.map((po) => (
                              <Badge key={po} variant={attained ? "default" : "secondary"}>{po}{attained ? <Check aria-hidden /> : null}</Badge>
                            ))
                          )}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
      {attainment.length > 0 && (
        <div className="rounded-md border p-3 text-sm">
          <p className="font-semibold">Program outcome attainment</p>
          <ul className="mt-1 space-y-1">
            {attainment.map((a) => (
              <li key={a.programOutcome.code}>
                {a.programOutcome.code} — {a.programOutcome.description}: {Math.round(a.attainmentRatio * 100)}%
                {a.inferred ? " (inferred — no assessment data)" : " (assessed)"} · {a.contributingCourses.length} contributing course(s)
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

async function IdsTab({ studentRecordId, isStudentActor }: { studentRecordId: string; isStudentActor: boolean }) {
  const rows = await prisma.generatedId.findMany({
    where: { studentId: studentRecordId, ...(isStudentActor ? { revokedAt: null } : {}) },
    orderBy: { createdAt: "desc" },
    include: { template: { select: { name: true } } },
  });
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No IDs generated yet. Use the ID Generator to create one.</p>;
  return (
    <div className="space-y-2">
      {rows.map((g) => (
        <div key={g.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
          <span className="font-medium">{g.template.name}</span>
          <span className="text-muted-foreground">{g.createdAt.toISOString().slice(0, 10)}</span>
          {g.revokedAt ? <Badge variant="destructive">revoked</Badge> : <Badge variant="outline">active</Badge>}
          <a className="underline" href={g.frontPngBlobUrl} target="_blank" rel="noreferrer">Front PNG</a>
          {g.backPngBlobUrl && <a className="underline" href={g.backPngBlobUrl} target="_blank" rel="noreferrer">Back PNG</a>}
          {g.snapshotBlobUrl && <a className="underline" href={g.snapshotBlobUrl} target="_blank" rel="noreferrer">3D snapshot</a>}
        </div>
      ))}
    </div>
  );
}

import { CreateHoldForm, ReleaseHoldButton } from "@/components/holds/hold-actions";
import { TransferOutButton } from "@/components/graduation/transfer-out-button";

async function HoldsTab({ studentRecordId, isAdmin }: { studentRecordId: string; isAdmin: boolean }) {
  const holds = await prisma.hold.findMany({ where: { studentId: studentRecordId }, orderBy: { createdAt: "desc" } });
  return (
    <div className="space-y-3">
      {isAdmin && <CreateHoldForm studentId={studentRecordId} />}
      {holds.map((h) => (
        <div key={h.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
          <Badge variant={h.severity === "BLOCKING" ? "destructive" : "secondary"}>{h.type} · {h.severity}</Badge>
          <span>{h.reason}</span>
          <span className="text-muted-foreground">blocks: {((h.blocksJson as string[]) ?? []).join(", ")} · {h.createdAt.toISOString().slice(0, 10)}</span>
          {h.releasedAt ? (
            <span className="text-muted-foreground">released {h.releasedAt.toISOString().slice(0, 10)}: {h.releaseReason}</span>
          ) : (
            isAdmin && <span className="ml-auto"><ReleaseHoldButton holdId={h.id} /></span>
          )}
        </div>
      ))}
      {holds.length === 0 && <p className="text-sm text-muted-foreground">No holds on this record.</p>}
    </div>
  );
}

async function TransferTab({ studentRecordId }: { studentRecordId: string }) {
  const credits = await prisma.transferCredit.findMany({
    where: { studentId: studentRecordId },
    orderBy: { createdAt: "desc" },
    include: { mappedSubject: { select: { code: true, title: true } } },
  });
  return (
    <div className="space-y-2">
      {credits.map((c) => (
        <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
          <span className="font-medium">{c.externalSubjectCode} — {c.externalSubjectTitle}</span>
          <span className="text-muted-foreground">{c.externalUnits}u · grade {c.externalGrade} · {c.externalInstitution} {c.externalSchoolYear}</span>
          <Badge variant={c.status === "APPROVED" ? "default" : c.status === "REJECTED" ? "destructive" : "secondary"}>{c.status}</Badge>
          {c.mappedSubject && <span>→ {c.mappedSubject.code}</span>}
          {c.documentBlobUrl && <a className="underline" href={c.documentBlobUrl} target="_blank" rel="noreferrer">TOR scan</a>}
        </div>
      ))}
      {credits.length === 0 && <p className="text-sm text-muted-foreground">No transfer credits recorded.</p>}
      <p className="text-xs text-muted-foreground">Approved credits count toward degree-audit requirements. Transfer credits never count toward residency.</p>
    </div>
  );
}

async function AuditTab({ studentRecordId }: { studentRecordId: string }) {
  const logs = await prisma.auditLog.findMany({
    where: { entity: "Student", entityId: studentRecordId },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { user: { select: { email: true, role: true } } },
  });
  if (logs.length === 0) return <p className="text-sm text-muted-foreground">No audit rows for this student yet.</p>;
  return (
    <div className="space-y-2">
      {logs.map((log) => {
        const meta = (log.metadata ?? {}) as { before?: unknown; after?: unknown };
        return (
          <div key={log.id} className="rounded-md border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{log.action}</Badge>
              <span className="text-muted-foreground">
                {log.createdAt.toISOString()} · {log.user?.email ?? "system"} ({log.user?.role ?? "—"})
              </span>
            </div>
            <details className="mt-2 text-xs">
              <summary className="cursor-pointer text-muted-foreground">Before / after</summary>
              <div className="mt-1 grid gap-2 md:grid-cols-2">
                <pre className="overflow-auto rounded bg-muted p-2">{JSON.stringify(meta.before ?? null, null, 2)}</pre>
                <pre className="overflow-auto rounded bg-muted p-2">{JSON.stringify(meta.after ?? null, null, 2)}</pre>
              </div>
            </details>
          </div>
        );
      })}
    </div>
  );
}

async function DetailContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const tabRaw = typeof sp.tab === "string" ? sp.tab : "profile";
  const tab: TabKey = (TABS.some((t) => t.key === tabRaw) ? tabRaw : "profile") as TabKey;

  const [result, user] = await Promise.all([getStudent(id), getCurrentUser()]);
  if (!result.ok) {
    if (result.error.code === "FORBIDDEN") return <ForbiddenBoundary forbidden error={new Error(result.error.message)} />;
    return <p className="text-sm text-destructive">{result.error.message}</p>;
  }
  const s = result.data as Record<string, unknown>;
  const canEdit = user?.role === "ADMIN" || user?.role === "REGISTRAR";

  const [pending, blockingHolds] = await Promise.all([
    prisma.rectificationRequest.findMany({
      where: { studentId: id, status: "PENDING" },
      orderBy: { createdAt: "desc" },
    }),
    prisma.hold.findMany({ where: { studentId: id, releasedAt: null, severity: "BLOCKING" }, orderBy: { createdAt: "desc" } }),
  ]);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">
          {String(s.lastName)}, {String(s.firstName)} {s.middleName ? `${String(s.middleName)[0]}.` : ""}
          {s.suffix ? ` ${String(s.suffix)}` : ""}
        </h1>
        <Badge>{String(s.status)}</Badge>
        {s.archived === true && <Badge variant="secondary">ARCHIVED</Badge>}
        {s.softDeleted === true && <Badge variant="destructive">DELETED {s.deletedAt ? `(${String(s.deletedAt).slice(0, 10)})` : ""}</Badge>}
        <span className="ml-auto inline-flex gap-2">
          <ExportDataButton studentId={id} />
          {canEdit && (
            <Button asChild size="sm">
              <Link href={`/students/${id}/edit`}>Edit</Link>
            </Button>
          )}
          {user?.role === "ADMIN" && <TransferOutButton studentId={id} />}
        </span>
      </div>

      {blockingHolds.length > 0 && (
        <div role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm">
          <span className="font-medium">Active blocking hold(s):</span>{" "}
          {blockingHolds.map((h) => `${h.type} — ${h.reason} (blocks ${((h.blocksJson as string[]) ?? []).join(", ")})`).join("; ")}
        </div>
      )}

      {pending.length > 0 && (
        <div role="status" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm dark:border-amber-800 dark:bg-amber-950">
          {pending.length} pending rectification request{pending.length === 1 ? "" : "s"}.{" "}
          <Link href="/rectifications" className="font-medium underline">Review queue</Link>
        </div>
      )}

      <nav className="flex gap-1 border-b" aria-label="Student sections">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/students/${id}?tab=${t.key}`}
            className={`px-3 py-2 text-sm ${t.key === tab ? "border-b-2 border-primary font-medium" : "text-muted-foreground hover:text-foreground"}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "profile" && (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-[1fr_320px]">
            <dl className="rounded-md border px-4">
              <Row label="Student ID" value={String(s.studentId)} />
              <Row label="LRN" value={String(s.lrn)} />
              <Row label="Email" value={String(s.email)} />
              <Row label="Phone" value={s.phone ? String(s.phone) : null} />
              <Row label="Address" value={s.address ? String(s.address) : null} />
              <Row label="Date of birth" value={s.dateOfBirth ? String(s.dateOfBirth).slice(0, 10) : null} />
              <Row label="Gender" value={String(s.gender)} />
              <Row label="Program" value={String(s.program)} />
              <Row label="Curriculum" value={String(s.curriculumVersion)} />
              <Row label="Year level" value={String(s.yearLevel)} />
              <Row label="Retention class" value={String(s.retentionClass)} />
            </dl>
            <div className="space-y-3 rounded-md border p-4">
              <p className="text-sm font-semibold">Photo</p>
              {canEdit ? (
                <PhotoUpload studentId={id} currentUrl={(s.photoUrl as string | null) ?? null} />
              ) : s.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={String(s.photoUrl)} alt="Student photo" className="size-20 rounded-md object-cover" />
              ) : (
                <p className="text-sm text-muted-foreground">No photo.</p>
              )}
              <div className="border-t pt-3">
                <RequestCorrectionButton studentId={id} />
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "enrollment" && (
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading enrollments…</p>}>
          <EnrollmentTab studentRecordId={id} />
        </Suspense>
      )}
      {tab === "ids" && (
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading IDs…</p>}>
          <IdsTab studentRecordId={id} isStudentActor={user?.role === "STUDENT"} />
        </Suspense>
      )}
      {tab === "holds" && <HoldsTab studentRecordId={id} isAdmin={user?.role === "ADMIN"} />}
      {tab === "transfer" && <TransferTab studentRecordId={id} />}
      {tab === "audit" && <AuditTab studentRecordId={id} />}
    </section>
  );
}

export default function StudentDetailPage({ params, searchParams }: PageProps<"/students/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading student…</p>}>
      <DetailContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
