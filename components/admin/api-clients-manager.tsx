"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createApiClient, deleteApiClient, rotateApiClientSecret } from "@/lib/api/clients";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export type ApiClientRow = {
  id: string; clientId: string; name: string; ownerOrg: string; isActive: boolean;
  rateLimitPerMin: number; scopes: string[]; createdAt: string;
};

const ALL_SCOPES = ["lrn:verify", "transfer:verify", "document:verify", "student:read:minimal", "enrollment:read:count_only"];

export function ApiClientsManager({ clients }: { clients: ApiClientRow[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onCreate(formData: FormData) {
    setBusy(true);
    setMsg(null);
    const scopes = ALL_SCOPES.filter((s) => formData.get(`scope:${s}`) === "on");
    const res = await createApiClient({
      name: String(formData.get("name")),
      ownerOrg: String(formData.get("ownerOrg")),
      scopes,
      redirectUris: String(formData.get("redirectUris") || "").split(",").map((s) => s.trim()).filter(Boolean),
      webhookUrl: String(formData.get("webhookUrl") || "") || undefined,
      rateLimitPerMin: Number(formData.get("rateLimitPerMin") || 60),
    });
    setBusy(false);
    if (!res.ok) return setMsg(res.error.message);
    setSecret(`client_id: ${res.data.clientId}\nclient_secret: ${res.data.clientSecret}\nStore this secret now — it is shown once.`);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <form action={onCreate} className="grid gap-2 rounded-md border p-3 sm:grid-cols-3">
        <p className="font-semibold sm:col-span-3">Register API client (Admin)</p>
        <label className="block space-y-1 text-sm">Name<Input name="name" required /></label>
        <label className="block space-y-1 text-sm">Owner org<Input name="ownerOrg" required /></label>
        <label className="block space-y-1 text-sm">Rate limit / min<Input name="rateLimitPerMin" type="number" min={1} defaultValue={60} /></label>
        <label className="block space-y-1 text-sm sm:col-span-2">Redirect URIs (comma list)<Input name="redirectUris" placeholder="https://partner.example/callback" /></label>
        <label className="block space-y-1 text-sm">Webhook URL<Input name="webhookUrl" placeholder="https://partner.example/hooks" /></label>
        <fieldset className="sm:col-span-3">
          <legend className="text-sm font-medium">Scopes</legend>
          <div className="flex flex-wrap gap-3">
            {ALL_SCOPES.map((s) => (
              <label key={s} className="inline-flex items-center gap-1 text-sm">
                <input type="checkbox" name={`scope:${s}`} defaultChecked /> {s}
              </label>
            ))}
          </div>
        </fieldset>
        {msg && <p className="text-sm text-destructive sm:col-span-3">{msg}</p>}
        {secret && <pre className="overflow-auto rounded bg-muted p-2 text-xs sm:col-span-3">{secret}</pre>}
        <div className="sm:col-span-3"><Button type="submit" size="sm" disabled={busy}>{busy ? "Creating…" : "Create client"}</Button></div>
      </form>

      <div className="space-y-2">
        {clients.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
            <span className="font-medium">{c.name}</span>
            <span className="font-mono text-xs">{c.clientId}</span>
            <span className="text-muted-foreground">{c.ownerOrg} · {c.rateLimitPerMin}/min · {c.scopes.join(", ")}</span>
            {!c.isActive && <span className="text-destructive">inactive</span>}
            <span className="ml-auto inline-flex gap-1">
              <Button size="sm" variant="outline" onClick={async () => { const r = await rotateApiClientSecret(c.id); if (r.ok) { setSecret(`New secret for ${c.clientId}:\n${r.data.clientSecret}`); toast.success("Secret rotated"); } else toast.error(r.error.message); }}>Rotate secret</Button>
              <Button size="sm" variant="destructive" onClick={async () => { const r = await deleteApiClient(c.id); if (r.ok) router.refresh(); else toast.error(r.error.message); }}>Deactivate</Button>
            </span>
          </div>
        ))}
        {clients.length === 0 && <p className="text-sm text-muted-foreground">No API clients.</p>}
      </div>
    </div>
  );
}
