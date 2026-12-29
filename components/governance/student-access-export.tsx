"use client";

import { useState } from "react";
import { exportStudentAccess } from "@/lib/governance/footprints";
import { Button } from "@/components/ui/button";

export function StudentAccessExportButton({ studentId }: { studentId: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <Button size="sm" variant="outline" onClick={async () => {
        const res = await exportStudentAccess(studentId);
        if (res.ok) {
          const blob = new Blob([res.data.content], { type: "text/csv" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `student-access-${studentId}.csv`;
          a.click();
          URL.revokeObjectURL(url);
          setMsg(`Exported ${res.data.rowCount} rows (audited).`);
        } else {
          setMsg(res.error.message);
        }
      }}>Export CSV</Button>
      {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
    </span>
  );
}
