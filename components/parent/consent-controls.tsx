"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { setGuardianConsent } from "@/lib/parent/actions";
import { Button } from "@/components/ui/button";

const RESOURCES = ["grades", "attendance", "finances", "conduct", "campus_services"] as const;

export function ConsentControls({ linkId, initial, shared }: { linkId: string; initial: boolean; shared: string[] }) {
  const router = useRouter();
  const [consent, setConsent] = useState(initial);
  const [resources, setResources] = useState<string[]>(shared);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(nextConsent: boolean) {
    setBusy(true);
    setMsg(null);
    const res = await setGuardianConsent(linkId, nextConsent, nextConsent ? resources : []);
    setBusy(false);
    if (!res.ok) return setMsg(res.error.message);
    setConsent(nextConsent);
    router.refresh();
  }

  return (
    <div className="space-y-2 rounded-md border p-3 text-sm">
      <p className="font-medium">Guardian sharing consent</p>
      <div className="flex flex-wrap gap-3">
        {RESOURCES.map((r) => (
          <label key={r} className="inline-flex items-center gap-1">
            <input
              type="checkbox"
              checked={resources.includes(r)}
              onChange={(e) => setResources((rs) => (e.target.checked ? [...rs, r] : rs.filter((x) => x !== r)))}
            />
            {r}
          </label>
        ))}
      </div>
      <div className="flex gap-2">
        <Button size="sm" disabled={busy} onClick={() => act(true)}>Grant consent</Button>
        <Button size="sm" variant="destructive" disabled={busy || !consent} onClick={() => act(false)}>Revoke consent</Button>
        <span className={consent ? "text-green-700 dark:text-green-400" : "text-muted-foreground"}>{consent ? "Sharing is ON" : "Sharing is OFF"}</span>
      </div>
      {msg && <p className="text-destructive">{msg}</p>}
    </div>
  );
}
