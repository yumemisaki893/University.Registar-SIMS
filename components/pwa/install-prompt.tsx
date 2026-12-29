"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

/** Subtle install banner: appears after the 2nd visit, dismissible (stored locally). */
export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      const visits = Number(localStorage.getItem("pwa-visits") ?? "0") + 1;
      localStorage.setItem("pwa-visits", String(visits));
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time visit-count reveal
      if (visits >= 2 && !localStorage.getItem("pwa-dismissed")) setVisible(true);
    } catch {
      /* storage unavailable */
    }
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setVisible(true);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  if (!visible) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 rounded-md border bg-accent px-3 py-2 text-sm print:hidden">
      <span>Install the Registrar app for faster, offline access.</span>
      <span className="ml-auto inline-flex gap-1">
        {deferred && (
          <Button size="sm" onClick={async () => { await deferred.prompt(); setVisible(false); }}>Install</Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setVisible(false);
            try { localStorage.setItem("pwa-dismissed", "1"); } catch { /* ignore */ }
          }}
        >
          Dismiss
        </Button>
      </span>
    </div>
  );
}
