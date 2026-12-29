import { Suspense } from "react";
import { requireUser } from "@/lib/auth/guards";
import { Badge } from "@/components/ui/badge";
import { getOwnFootprint } from "@/lib/governance/footprints";

async function MyFootprintPageContent({ searchParams }: PageProps<"/my-footprint">) {
  const actor = await requireUser();
  const sp = await searchParams;
  const page = Number(typeof sp?.page === "string" ? sp.page : "1") || 1;
  const result = await getOwnFootprint({ page, pageSize: 25 }).catch(() => null);
  const rows = result?.ok ? result.data.rows : [];
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">My Footprint</h1>
      <p className="rounded-md border p-3 text-sm">This is the record of your activity in the system. You can request a copy of this data under the Data Privacy Act.</p>
      <p className="text-sm text-muted-foreground">Signed in as {actor.role}. Rows showing “Your profile was viewed…” identify the viewer by role label only{process.env.STUDENT_FOOTPRINT_FULL_TRANSPARENCY === "true" ? " (full transparency enabled)" : ""}.</p>
      <div className="space-y-1">
        {rows.map((r, i) => (
          <div key={i} className="rounded-md border p-2 text-sm">
            <span className="font-mono text-xs">{r.at.slice(0, 19).replace("T", " ")}</span>{" "}
            <Badge variant="outline">{r.kind === "PROFILE_VIEWED" ? "PROFILE VIEWED" : r.kind}</Badge>{" "}
            {r.kind === "PROFILE_VIEWED"
              ? <span>Your profile was viewed by a {r.actorRole ?? "staff member"} on {r.at.slice(0, 10)} ({r.action}).</span>
              : <span><span className="font-medium">{r.action}</span> <span className="text-muted-foreground">{r.entityType ?? ""}{r.outcome ? ` · ${r.outcome}` : ""}</span></span>}
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">No footprint rows yet.</p>}
      </div>
      {result?.ok && <p className="text-sm text-muted-foreground">{result.data.total} rows · page {result.data.page}</p>}
    </section>
  );
}

export default function MyFootprintPage(props: Parameters<typeof MyFootprintPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <MyFootprintPageContent {...props} />
    </Suspense>
  );
}
