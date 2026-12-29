"use client";

import { useEffect, useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { listNotifications, markAllNotificationsRead } from "@/lib/notifications/actions";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

type Row = { id: string; title: string; body: string; linkUrl: string | null; readAt: string | null; createdAt: string; type: string };

export function NotificationBell() {
  const [unreadBase, setUnreadBase] = useState(0);
  const [unread, markOptimistic] = useOptimistic(unreadBase, (_state: number, action: "read-all") => (action === "read-all" ? 0 : _state));
  const [rows, setRows] = useState<Row[]>([]);
  const [open, setOpen] = useState(false);
  const [, startTransition] = useTransition();

  const refresh = async () => {
    const res = await listNotifications(false, 1);
    setRows(res.rows as unknown as Row[]);
    setUnreadBase(res.unread);
  };

  useEffect(() => {
    // Initial unread count fetch on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, []);

  function onMarkAll() {
    startTransition(async () => {
      markOptimistic("read-all");
      await markAllNotificationsRead();
      toast.success("All notifications marked read");
      await refresh();
    });
  }

  return (
    <div className="relative">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={unread > 0 ? `${unread} unread notifications` : "Notifications"}
        onClick={() => {
          setOpen((v) => !v);
          if (!open) void refresh();
        }}
        className="relative"
      >
        <Bell className="size-5" aria-hidden />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex size-5 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </Button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 rounded-md border bg-popover p-2 shadow-md" role="dialog" aria-label="Notifications">
          <div className="flex items-center justify-between px-1 py-1">
            <p className="text-sm font-medium">Notifications</p>
            <button type="button" className="text-xs underline" onClick={onMarkAll}>Mark all read</button>
          </div>
          <ul className="max-h-80 space-y-1 overflow-auto">
            {rows.slice(0, 10).map((n) => (
              <li key={n.id} className={`rounded px-2 py-1.5 text-sm ${n.readAt ? "" : "bg-accent/60 font-medium"}`}>
                {n.linkUrl ? <Link href={n.linkUrl} onClick={() => setOpen(false)}>{n.title}</Link> : n.title}
                <span className="block text-xs font-normal text-muted-foreground">{n.body}</span>
              </li>
            ))}
            {rows.length === 0 && <li className="px-2 py-1 text-sm text-muted-foreground">No notifications.</li>}
          </ul>
          <Link href="/notifications" onClick={() => setOpen(false)} className="block px-1 pt-1 text-xs underline">
            View all
          </Link>
        </div>
      )}
    </div>
  );
}
