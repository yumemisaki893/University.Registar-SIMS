"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Bell, BellOff } from "lucide-react";
import { listNotifications, markAllNotificationsRead } from "@/lib/notifications/actions";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

type Row = { id: string; title: string; body: string; linkUrl: string | null; readAt: string | null; createdAt: string; type: string };

export function NotificationBell() {
  const [unreadBase, setUnreadBase] = useState(0);
  const [unread, markOptimistic] = useOptimistic(unreadBase, (_state: number, action: "read-all") => (action === "read-all" ? 0 : _state));
  const [rows, setRows] = useState<Row[]>([]);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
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

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onPointer = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open]);

  function onMarkAll() {
    startTransition(async () => {
      markOptimistic("read-all");
      await markAllNotificationsRead();
      toast.success("All notifications marked read");
      await refresh();
    });
  }

  return (
    <div className="relative" ref={rootRef}>
      <Button
        ref={triggerRef}
        type="button"
        variant="ghost"
        size="icon"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unread > 0 ? `${unread} unread notifications` : "Notifications"}
        onClick={() => {
          setOpen((v) => !v);
          if (!open) void refresh();
        }}
        className="relative"
      >
        <Bell aria-hidden />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex size-5 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </Button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 rounded-lg border bg-popover p-2 shadow-md" role="dialog" aria-label="Notifications">
          <div className="flex items-center justify-between px-1 py-1">
            <p className="text-sm font-medium">Notifications</p>
            <button type="button" className="min-h-11 rounded-md px-2 text-xs underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={onMarkAll}>Mark all read</button>
          </div>
          <ul className="max-h-80 space-y-1 overflow-auto">
            {rows.slice(0, 10).map((n) => (
              <li key={n.id} className={`rounded px-2 py-1.5 text-sm ${n.readAt ? "" : "bg-accent/60 font-medium"}`}>
                {n.linkUrl ? <Link href={n.linkUrl} onClick={() => setOpen(false)}>{n.title}</Link> : n.title}
                <span className="block text-xs font-normal text-muted-foreground">{n.body}</span>
              </li>
            ))}
            {rows.length === 0 && (
              <li className="flex items-center gap-2 px-2 py-3 text-sm text-muted-foreground">
                <BellOff className="size-4 shrink-0" aria-hidden /> No notifications.
              </li>
            )}
          </ul>
          <Link href="/notifications" onClick={() => setOpen(false)} className="flex min-h-11 items-center rounded-md px-2 text-xs underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            View all
          </Link>
        </div>
      )}
    </div>
  );
}
