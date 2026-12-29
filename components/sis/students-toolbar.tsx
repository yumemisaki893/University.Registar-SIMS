"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type ToolbarState = {
  q: string;
  program?: string;
  yearLevel?: number;
  status?: string;
  page: number;
  pageSize: number;
};

const selectCls =
  "h-9 rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

export function StudentsToolbar({ initial, programs, showNew }: { initial: ToolbarState; programs: string[]; showNew: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(initial.q);
  const first = useRef(true);

  const replace = (patch: Partial<ToolbarState>) => {
    const next = new URLSearchParams(params.toString());
    const merged = { ...initial, ...patch, page: patch.page ?? 1 };
    for (const key of ["q", "program", "yearLevel", "status"] as const) {
      const v = merged[key];
      if (v !== undefined && v !== "" && v !== null) next.set(key, String(v));
      else next.delete(key);
    }
    next.set("page", String(merged.page));
    next.set("pageSize", String(merged.pageSize));
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  // Debounced search input → URL.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => replace({ q }), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search name, ID, LRN, email…"
        className="w-64"
        aria-label="Search students"
      />
      <select
        aria-label="Program"
        className={selectCls}
        value={initial.program ?? ""}
        onChange={(e) => replace({ program: e.target.value || undefined })}
      >
        <option value="">All programs</option>
        {programs.map((p) => (
          <option key={p} value={p}>{p}</option>
        ))}
      </select>
      <select
        aria-label="Year level"
        className={selectCls}
        value={initial.yearLevel ?? ""}
        onChange={(e) => replace({ yearLevel: e.target.value ? Number(e.target.value) : undefined })}
      >
        <option value="">All years</option>
        {[1, 2, 3, 4, 5, 6].map((y) => (
          <option key={y} value={y}>Year {y}</option>
        ))}
      </select>
      <select
        aria-label="Status"
        className={selectCls}
        value={initial.status ?? ""}
        onChange={(e) => replace({ status: e.target.value || undefined })}
      >
        <option value="">All statuses</option>
        <option value="ACTIVE">ACTIVE</option>
        <option value="INACTIVE">INACTIVE</option>
        <option value="GRADUATED">GRADUATED</option>
      </select>
      {showNew && (
        <span className="ml-auto inline-flex gap-2">
          <Button asChild variant="outline">
            <Link href="/students/import">Import CSV</Link>
          </Button>
          <Button asChild>
            <Link href="/students/new">New Student</Link>
          </Button>
        </span>
      )}
    </div>
  );
}

export function PaginationFooter({ state, total, totalPages }: { state: ToolbarState; total: number; totalPages: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const go = (patch: Partial<ToolbarState>) => {
    const next = new URLSearchParams(params.toString());
    const merged = { ...state, ...patch };
    next.set("page", String(merged.page));
    next.set("pageSize", String(merged.pageSize));
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      <span>
        {total} student{total === 1 ? "" : "s"} · page {state.page} of {totalPages}
      </span>
      <span className="ml-auto inline-flex items-center gap-1">
        Page size
        <select
          aria-label="Page size"
          className={selectCls}
          value={state.pageSize}
          onChange={(e) => go({ pageSize: Number(e.target.value), page: 1 })}
        >
          {[10, 25, 50].map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
        <Button variant="outline" size="sm" disabled={state.page <= 1} onClick={() => go({ page: state.page - 1 })}>
          Previous
        </Button>
        <Button variant="outline" size="sm" disabled={state.page >= totalPages} onClick={() => go({ page: state.page + 1 })}>
          Next
        </Button>
      </span>
    </div>
  );
}
