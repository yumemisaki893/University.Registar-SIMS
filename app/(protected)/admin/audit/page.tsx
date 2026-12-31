import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { searchAudit } from "@/lib/audit/explorer";
import { AuditExportButtons } from "@/components/admin/audit-export";
import { Badge } from "@/components/ui/badge";
import { redactDeep } from "@/lib/audit/redact";
import { Input } from "@/components/ui/input";

const ENTITY_LINK: Record<string, (id: string) => string> = {
  Student: (id) => `/students/${id}`,
  IdTemplate: (id) => `/admin/templates/${id}`,
  Subject: () => `/admin/subjects`,
  Section: () => `/admin/sections`,
  Term: () => `/admin/terms`,
  Enrollment: () => `/admin/overrides`,
  GeneratedId: () => `/admin/templates`,
  IdBatch: (id) => `/admin/ids/batches/${id}`,
  RectificationRequest: () => `/admin/rectifications`,
  DsarRequest: () => `/privacy`,
};

async function AuditExplorerPageContent({ searchParams }: PageProps<"/admin/audit">) {
  const actor = await requireRole("ADMIN");
  const sp = await searchParams;
  const get = (k: string) => (typeof sp?.[k] === "string" ? (sp[k] as string) : undefined);
  const filter = {
    actorId: get("actorId"),
    actions: get("action")?.split(",").filter(Boolean),
    entityType: get("entityType"),
    entityId: get("entityId"),
    from: get("from"),
    to: get("to"),
    q: get("q"),
    departmentId: get("departmentId"),
    campusId: get("campusId"),
    page: Number(get("page") ?? 1) || 1,
    pageSize: 100,
  };
  const myActionsOnly = get("mine") === "1";
  if (myActionsOnly) filter.actorId = actor.id;

  const [result, actors, departments, campuses] = await Promise.all([
    searchAudit(filter),
    prisma.auditLog.findMany({ select: { userId: true, user: { select: { email: true } } }, distinct: ["userId"], take: 200 }),
    prisma.department.findMany({ orderBy: { name: "asc" }, select: { id: true, code: true, name: true } }).catch(() => []),
    prisma.institutionCampus.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }).catch(() => []),
  ]);

  const pageLink = (page: number) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...filter, page: String(page) })) {
      if (v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0)) {
        params.set(k, Array.isArray(v) ? v.join(",") : String(v));
      }
    }
    if (myActionsOnly) params.set("mine", "1");
    return `/admin/audit?${params.toString()}`;
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Audit Log Explorer</h1>
        <span className="ml-auto inline-flex gap-2">
          <Link className="text-sm underline" href={`/admin/audit?mine=1`}>My actions</Link>
          <AuditExportButtons filter={filter} />
        </span>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-2 rounded-md border p-3">
        <label className="block space-y-1 text-sm">Actor
          <select name="actorId" defaultValue={filter.actorId ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="">anyone</option>
            <option value="system">system</option>
            <option value="public">public</option>
            {actors.filter((a) => a.userId).map((a) => (
              <option key={a.userId} value={a.userId!}>{a.user?.email}</option>
            ))}
          </select>
        </label>
        <label className="block space-y-1 text-sm">Action (comma list)<Input name="action" defaultValue={filter.actions?.join(",") ?? ""} placeholder="id.generate, enrollment.create" /></label>
        <label className="block space-y-1 text-sm">Entity type<Input name="entityType" defaultValue={filter.entityType ?? ""} /></label>
        <label className="block space-y-1 text-sm">Entity ID<Input name="entityId" defaultValue={filter.entityId ?? ""} /></label>
        <label className="block space-y-1 text-sm">From<Input name="from" type="date" defaultValue={filter.from?.slice(0, 10) ?? ""} /></label>
        <label className="block space-y-1 text-sm">To<Input name="to" type="date" defaultValue={filter.to?.slice(0, 10) ?? ""} /></label>
        <label className="block space-y-1 text-sm">Search JSON<Input name="q" defaultValue={filter.q ?? ""} placeholder="text in before/after" /></label>
        <label className="block space-y-1 text-sm">Department
          <select name="departmentId" defaultValue={filter.departmentId ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="">any</option>
            <option value="null">— none (global/legacy) —</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.code} — {d.name}</option>)}
          </select>
        </label>
        <label className="block space-y-1 text-sm">Campus
          <select name="campusId" defaultValue={filter.campusId ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm">
            <option value="">any</option>
            <option value="null">— none —</option>
            {campuses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
          </select>
        </label>
        <button type="submit" className="inline-flex h-9 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground">Filter</button>
      </form>

      <p className="text-sm text-muted-foreground">{result.total} rows · page {result.page}/{result.totalPages}</p>

      <div className="space-y-2">
        {result.rows.map((r) => {
          const meta = (r.metadata ?? {}) as { before?: unknown; after?: unknown };
          const actorLabel = (r.user as { email?: string } | null)?.email ?? "system/public";
          const entityLink = r.entityId && ENTITY_LINK[String(r.entity)] ? ENTITY_LINK[String(r.entity)]!(String(r.entityId)) : null;
          return (
            <div key={String(r.id)} className="rounded-md border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground">{String(r.createdAt).slice(0, 19).replace("T", " ")}</span>
                <Badge variant="outline">{String(r.action)}</Badge>
                <span>{actorLabel}</span>
                <span className="text-muted-foreground">{String(r.entity)}{r.entityId ? ` · ` : ""}</span>
                {entityLink ? <Link className="underline" href={entityLink}>{String(r.entityId)}</Link> : <span>{String(r.entityId ?? "")}</span>}
              </div>
              <details className="mt-2 text-xs">
                <summary className="cursor-pointer text-muted-foreground">Diff (before / after)</summary>
                <div className="mt-1 grid gap-2 md:grid-cols-2">
                  <pre className="overflow-auto rounded bg-muted p-2">{JSON.stringify(redactDeep(meta.before ?? null), null, 2)}</pre>
                  <pre className="overflow-auto rounded bg-muted p-2">{JSON.stringify(redactDeep(meta.after ?? null), null, 2)}</pre>
                </div>
              </details>
            </div>
          );
        })}
        {result.rows.length === 0 && <p className="text-sm text-muted-foreground">No audit rows match.</p>}
      </div>

      <div className="flex gap-2">
        {result.page > 1 && <Link className="inline-flex min-h-11 items-center gap-1 text-sm underline" href={pageLink(result.page - 1)}><ArrowLeft className="size-4" aria-hidden /> Previous</Link>}
        {result.page < result.totalPages && <Link className="inline-flex min-h-11 items-center gap-1 text-sm underline" href={pageLink(result.page + 1)}>Next <ArrowRight className="size-4" aria-hidden /></Link>}
      </div>
    </section>
  );
}

export default function AuditExplorerPage(props: Parameters<typeof AuditExplorerPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <AuditExplorerPageContent {...props} />
    </Suspense>
  );
}
