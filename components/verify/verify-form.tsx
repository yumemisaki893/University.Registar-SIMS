"use client";

import { useState } from "react";
import { verifyPublic, type PublicVerifyResult } from "@/lib/verify/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function VerifyForm() {
  const [sid, setSid] = useState("");
  const [token, setToken] = useState("");
  const [payload, setPayload] = useState<string>("");
  const [result, setResult] = useState<PublicVerifyResult | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      let useSid = sid.trim();
      let useToken: string | null = token.trim() || null;
      if (payload.trim()) {
        try {
          const parsed = JSON.parse(payload.trim()) as { v?: number; sid?: string; t?: string };
          if (parsed.v === 2 && parsed.sid && parsed.t) {
            useSid = parsed.sid;
            useToken = parsed.t;
          } else if (parsed.v === 1) {
            useSid = parsed.sid ?? useSid;
            useToken = null; // v1 → server answers "regenerate"
          }
        } catch {
          useSid = payload.trim();
        }
      }
      const res = await verifyPublic(useSid, useToken);
      setResult(res);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={onSubmit} className="space-y-3">
        <label className="block space-y-1 text-sm font-medium">
          QR payload (paste scanned JSON) — optional
          <Input value={payload} onChange={(e) => setPayload(e.target.value)} placeholder='{"v":2,"sid":"…","t":"…"}' />
        </label>
        <label className="block space-y-1 text-sm font-medium">
          Student record ID
          <Input value={sid} onChange={(e) => setSid(e.target.value)} placeholder="sid from QR" />
        </label>
        <label className="block space-y-1 text-sm font-medium">
          Verification token (t)
          <Input value={token} onChange={(e) => setToken(e.target.value)} placeholder="22-char token from QR" />
        </label>
        <Button type="submit" disabled={busy} className="w-full">{busy ? "Verifying…" : "Verify ID"}</Button>
      </form>
      {result && (
        <div className="rounded-md border p-3 text-sm" role="status">
          <p className="font-semibold">{result.valid ? "This ID is valid" : `Not valid${result.reason ? ` (${result.reason})` : ""}`}</p>
          {result.reason === "regenerate" && <p className="mt-1 text-muted-foreground">This is an old QR format — please regenerate your ID to get a verifiable QR.</p>}
          {result.reason === "revoked" && <p className="mt-1 text-muted-foreground">This ID has been revoked.</p>}
          {result.reason === "expired" && <p className="mt-1 text-muted-foreground">This ID has expired.</p>}
          {result.reason === "rate_limited" && (
            <p className="mt-1 text-muted-foreground">Too many attempts. Retry in {result.retryAfterSeconds ?? 60}s.</p>
          )}
          {result.valid && (
            <dl className="mt-2 space-y-1">
              <div className="flex justify-between"><dt className="text-muted-foreground">Name</dt><dd>{result.studentNameMasked}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Program</dt><dd>{result.program}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Status</dt><dd>{result.status}</dd></div>
            </dl>
          )}
          <p className="mt-2 text-xs text-muted-foreground">Attempts remaining: {result.attemptsRemaining}/10 per minute</p>
        </div>
      )}
    </div>
  );
}
