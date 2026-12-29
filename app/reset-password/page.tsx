"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { completePasswordReset } from "@/lib/governance/accounts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ResetPasswordPage() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <main className="mx-auto max-w-sm space-y-4 p-4 py-10">
      <h1 className="text-2xl font-semibold">Set your password</h1>
      <form className="space-y-3" action={async (fd) => {
        const res = await completePasswordReset(token, String(fd.get("password")));
        setMsg(res.ok ? "Password set. You can now sign in." : res.error.message);
      }}>
        <label className="block space-y-1 text-sm">New password (min 10 chars)<Input name="password" type="password" required minLength={10} /></label>
        <Button type="submit" className="w-full">Set password</Button>
      </form>
      {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
    </main>
  );
}
