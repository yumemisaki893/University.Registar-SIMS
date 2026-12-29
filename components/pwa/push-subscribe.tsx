"use client";

import { useState } from "react";
import { subscribePush } from "@/lib/push/actions";
import { Button } from "@/components/ui/button";

export function PushSubscribeButton() {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

  async function subscribe() {
    setBusy(true);
    setMsg(null);
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        setMsg("Push notifications are not supported on this browser.");
        return;
      }
      if (!publicKey) {
        setMsg("Push is not configured on this deployment yet (VAPID keys missing).");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setMsg("Permission denied.");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const sub = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: Uint8Array.from(atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)).buffer as ArrayBuffer,
      });
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      const res = await subscribePush({ endpoint: json.endpoint, keys: json.keys });
      setMsg(res.ok ? "Subscribed to push notifications." : res.error.message);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Subscription failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" disabled={busy} onClick={subscribe}>{busy ? "Subscribing…" : "Enable push notifications"}</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
