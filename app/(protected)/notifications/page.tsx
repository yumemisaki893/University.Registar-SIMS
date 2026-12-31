import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { requireUser } from "@/lib/auth/guards";
import { listNotifications } from "@/lib/notifications/actions";
import { Badge } from "@/components/ui/badge";
import { MarkAllReadButton } from "@/components/notifications/mark-all-read";

async function NotificationsPageContent({ searchParams }: PageProps<"/notifications">) {
  await requireUser();
  const sp = await searchParams;
  const unreadOnly = sp?.unread === "1";
  const page = Number(typeof sp?.page === "string" ? sp.page : "1") || 1;
  const result = await listNotifications(unreadOnly, page);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Notifications</h1>
        <Badge>{result.unread} unread</Badge>
        <span className="ml-auto inline-flex items-center gap-2">
          <Link className="text-sm underline" href={unreadOnly ? "/notifications" : "/notifications?unread=1"}>
            {unreadOnly ? "Show all" : "Unread only"}
          </Link>
          <MarkAllReadButton />
        </span>
      </div>
      <div className="space-y-2">
        {result.rows.map((n) => (
          <div key={String(n.id)} className={`rounded-md border p-3 text-sm ${n.readAt ? "" : "border-primary/40 bg-accent/40"}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{String(n.title)}</span>
              <Badge variant="outline">{String(n.type)}</Badge>
              <span className="text-xs text-muted-foreground">{String(n.createdAt).slice(0, 19).replace("T", " ")}</span>
            </div>
            <p className="mt-1 text-muted-foreground">{String(n.body)}</p>
            {n.linkUrl ? <Link className="mt-1 inline-block text-sm underline" href={String(n.linkUrl)}>Open</Link> : null}
          </div>
        ))}
        {result.rows.length === 0 && <p className="text-sm text-muted-foreground">No notifications.</p>}
      </div>
      <div className="flex gap-2 text-sm">
        {page > 1 && <Link className="inline-flex min-h-11 items-center gap-1 underline" href={`/notifications?page=${page - 1}${unreadOnly ? "&unread=1" : ""}`}><ArrowLeft className="size-4" aria-hidden /> Previous</Link>}
        {page < result.totalPages && <Link className="inline-flex min-h-11 items-center gap-1 underline" href={`/notifications?page=${page + 1}${unreadOnly ? "&unread=1" : ""}`}>Next <ArrowRight className="size-4" aria-hidden /></Link>}
      </div>
    </section>
  );
}

export default function NotificationsPage(props: Parameters<typeof NotificationsPageContent>[0]) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Loading…</p>}>
      <NotificationsPageContent {...props} />
    </Suspense>
  );
}
