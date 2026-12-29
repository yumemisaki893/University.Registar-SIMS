"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { submitGraduationApplication } from "@/lib/graduation/actions";
import { Button } from "@/components/ui/button";

export function ApplyGraduationButton({ termId, curriculumId }: { termId: string; curriculumId: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        disabled={busy}
        onClick={async () => {
          if (!window.confirm("Submit your graduation application? Clearance review will begin.")) return;
          setBusy(true);
          setMsg(null);
          const res = await submitGraduationApplication(termId, curriculumId);
          setBusy(false);
          setMsg(res.ok ? "Application submitted — clearance pending." : res.error.message);
          if (res.ok) router.refresh();
        }}
      >
        Submit graduation application
      </Button>
      {msg && <span className="text-sm text-muted-foreground">{msg}</span>}
    </span>
  );
}
