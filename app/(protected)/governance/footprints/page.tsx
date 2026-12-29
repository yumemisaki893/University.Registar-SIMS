import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { Badge } from "@/components/ui/badge";
import { listViewableFootprintTargets } from "@/lib/governance/footprints";

async function FootprintsPageContent({ searchParams }: PageProps<"/governance/footprints">) {
  const actor = await requireRole("ICT_ADMIN", "ICT_SENIOR", "REGISTRAR_DIRECTOR", "ADMIN", "DEPARTMENT_ADMIN", "DEPARTMENT_HEAD", "DEPARTMENT_REGISTRAR", "FACULTY", "STUDENT", "OBSERVER");
  const sp = await searchParams;
  const get = (k: string) => (typeof sp?.[k] === "string" ? (sp[k] as string) : undefined);
  const result = await listViewableFootprintTargets({ q: get("q"), roleClass: get("roleClass") || undefined, departmentId: get("departmentId") || undefined, page: Number(get("page") ?? 1) || 1, pageSize: 25 }).catch(() => null);
  const rows = (result?.ok ? result.data.rows : []) as Array<{ id: string; name: string | null; email: string; role: string; classification: string; studentNumber: string | null }>;
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Digital Footprints</h1>
      <p className="text-sm text-muted-foreground">
        Asymmetric visibility is enforced server-side. Faculty and students see only themselves; ICT_ADMIN/ICT_SENIOR and REGISTRAR_DIRECTOR see registrar staff and instructors; ICT staff footprints are visible only to ICT_ADMIN/ICT_SENIOR/ADMIN; ADMIN footprints only to ADMIN. Every view is itself logged (meta-audit).
      </p>
      <form method="get" className="flex flex-wrap items-end gap-2 rounded-md border p-3">
        <label className="block space-y-1 text-sm">Search<Input name="q" defaultValue={get("q") ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" /></label>
        <label className="block space-y-1 text-sm">Role class<select name="roleClass" defaultValue={get("roleClass") ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm"><option value="">any permitted</option><option>REGISTRAR_STAFF</option><option>INSTRUCTOR</option><option>ICT_STAFF</option><option>ADMIN</option></select></label>
        <button className="h-9 rounded-md bg-primary px-3 text-sm text-primary-foreground" type="submit">Search</button>
      </form>
      <div className="space-y-2">
        {rows.map((u) => (
          <Link key={u.id} href={`/governance/footprints/${u.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{u.name ?? u.email}</span>
            <Badge variant="outline">{u.role}</Badge>
            <Badge variant="secondary">{u.classification.replace(/_/g, " ")}</Badge>
            <span className="text-muted-foreground">{u.email}{u.studentNumber ? ` · ${u.studentNumber}` : ""}{u.id === actor.id ? " · (you)" : ""}</span>
          </Link>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No viewable targets match.</p>}
      </div>
      {result?.ok && <p className="text-sm text-muted-foreground">{result.data.total} viewable targets · page {result.data.page}</p>}
    </section>
  );
}

function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} />;
}

export default function FootprintsPage(props: Parameters<typeof FootprintsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <FootprintsPageContent {...props} />
    </Suspense>
  );
}
