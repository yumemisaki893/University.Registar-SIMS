"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { deactivateTemplate, deleteTemplate, setDefaultTemplate } from "@/lib/id/actions";
import { revokeGeneratedId } from "@/lib/blob/uploads";
import { Button } from "@/components/ui/button";

export function TemplateActions({ templateId, isDefault, isActive }: { templateId: string; isDefault: boolean; isActive: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(label: string, fn: () => Promise<{ ok: boolean; error?: { message: string } }>) {
    if (!window.confirm(`${label} this template?`)) return;
    setBusy(true);
    setMsg(null);
    const res = await fn();
    setBusy(false);
    setMsg(res.ok ? "Done." : res.error?.message ?? "Failed.");
    if (res.ok) router.refresh();
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {!isDefault && <Button size="sm" variant="outline" disabled={busy} onClick={() => run("Set default", () => setDefaultTemplate(templateId))}>Set default</Button>}
      {isActive && <Button size="sm" variant="ghost" disabled={busy} onClick={() => run("Deactivate", () => deactivateTemplate(templateId))}>Deactivate</Button>}
      <Button size="sm" variant="destructive" disabled={busy} onClick={() => run("Delete", () => deleteTemplate(templateId))}>Delete</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}

export function RevokeIdButton({ generatedId }: { generatedId: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-1">
      <Button
        size="sm"
        variant="destructive"
        onClick={async () => {
          if (!window.confirm("Revoke this generated ID?")) return;
          const res = await revokeGeneratedId(generatedId);
          setMsg(res.ok ? "Revoked." : res.error.message);
          if (res.ok) router.refresh();
        }}
      >
        Revoke
      </Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
