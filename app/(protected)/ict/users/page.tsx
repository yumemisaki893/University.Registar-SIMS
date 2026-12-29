import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { Badge } from "@/components/ui/badge";
import { listUsers } from "@/lib/governance/accounts";

async function IctUsersPageContent({ searchParams }: PageProps<"/ict/users">) {
  await requireRole("ICT_ADMIN", "ICT_SENIOR", "ADMIN", "REGISTRAR_DIRECTOR", "DEPARTMENT_ADMIN", "DEPARTMENT_REGISTRAR");
  const sp = await searchParams;
  const get = (k: string) => (typeof sp?.[k] === "string" ? (sp[k] as string) : undefined);
  const [result, departments, campuses] = await Promise.all([
    listUsers({ q: get("q"), role: get("role"), departmentId: get("departmentId"), campusId: get("campusId"), status: get("status"), page: Number(get("page") ?? 1) || 1, pageSize: 25 }).catch(() => null),
    prisma.department.findMany({ orderBy: { name: "asc" }, select: { id: true, code: true, name: true } }).catch(() => []),
    prisma.institutionCampus.findMany({ orderBy: { code: "asc" }, select: { id: true, code: true } }).catch(() => []),
  ]);
  const rows = (result?.ok ? result.data.rows : []) as Array<{ id: string; email: string; name: string | null; role: string; isActive: boolean; departmentScopes?: Array<{ department: { code: string } }> }>;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold">Users</h1>
        <Link className="ml-auto text-sm underline" href="/ict/users/new">Create account</Link>
      </div>
      <form method="get" className="flex flex-wrap items-end gap-2 rounded-md border p-3">
        <label className="block space-y-1 text-sm">Search<Input name="q" defaultValue={get("q") ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" /></label>
        <label className="block space-y-1 text-sm">Role<Input name="role" defaultValue={get("role") ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm" placeholder="ICT_ADMIN…" /></label>
        <label className="block space-y-1 text-sm">Department<select name="departmentId" defaultValue={get("departmentId") ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm"><option value="">any</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}</select></label>
        <label className="block space-y-1 text-sm">Campus<select name="campusId" defaultValue={get("campusId") ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm"><option value="">any</option>{campuses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
        <label className="block space-y-1 text-sm">Status<select name="status" defaultValue={get("status") ?? ""} className="flex h-9 rounded-md border border-input bg-transparent px-2 text-sm"><option value="">any</option><option>ACTIVE</option><option>INACTIVE</option></select></label>
        <button className="h-9 rounded-md bg-primary px-3 text-sm text-primary-foreground" type="submit">Filter</button>
      </form>
      <div className="space-y-2">
        {rows.map((u) => (
          <Link key={u.id} href={`/ict/users/${u.id}`} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{u.name ?? u.email}</span>
            <Badge variant="outline">{u.role}</Badge>
            <Badge variant={u.isActive ? "default" : "destructive"}>{u.isActive ? "ACTIVE" : "INACTIVE"}</Badge>
            <span className="text-muted-foreground">{u.email}{u.departmentScopes?.length ? ` · ${u.departmentScopes.map((s) => s.department.code).join(", ")}` : ""}</span>
          </Link>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No users match (scoped roles see only their departments).</p>}
      </div>
      {result?.ok && <p className="text-sm text-muted-foreground">{result.data.total} users · page {result.data.page}</p>}
    </section>
  );
}

function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} />;
}

export default function IctUsersPage(props: Parameters<typeof IctUsersPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <IctUsersPageContent {...props} />
    </Suspense>
  );
}
