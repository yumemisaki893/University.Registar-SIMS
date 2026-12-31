"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Search, SearchX } from "lucide-react";
import { searchGlobal, type GlobalSearchResult } from "@/lib/search/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const EMPTY: GlobalSearchResult = { students: [], subjects: [], templates: [], generatedIds: [], audit: [] };

export function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<GlobalSearchResult>(EMPTY);
  const [searchedFor, setSearchedFor] = useState("");
  const loading = open && q.trim().length >= 2 && searchedFor !== q.trim();
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(async () => {
      if (q.trim().length < 2) {
        setResults(EMPTY);
        setSearchedFor("");
        return;
      }
      setResults(await searchGlobal(q));
      setSearchedFor(q.trim());
    }, 300);
    return () => clearTimeout(t);
  }, [q, open]);

  const groups: { title: string; items: GlobalSearchResult[keyof GlobalSearchResult] }[] = [
    { title: "Students", items: results.students },
    { title: "Subjects", items: results.subjects },
    { title: "Templates", items: results.templates },
    { title: "Generated IDs", items: results.generatedIds },
    { title: "Audit", items: results.audit },
  ];

  return (
    <>
      <Button ref={triggerRef} variant="outline" size="sm" className="h-10 gap-2 text-muted-foreground" onClick={() => setOpen(true)} aria-label="Global search (Command K)" aria-expanded={open} aria-haspopup="dialog">
        <Search aria-hidden />
        <span className="hidden md:inline">Search…</span>
        <kbd className="hidden rounded border px-1 text-[10px] md:inline">⌘K</kbd>
      </Button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-24" role="dialog" aria-modal="true" aria-label="Global search" onClick={close}>
          <div className="w-full max-w-lg rounded-lg border bg-popover p-3 shadow-lg" onClick={(e) => e.stopPropagation()}>
            <Input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search students, subjects, templates, IDs, audit…" aria-label="Search" />
            <div className="mt-2 max-h-80 space-y-2 overflow-auto" aria-live="polite">
              {groups.map((g) =>
                g.items.length > 0 ? (
                  <div key={g.title}>
                    <p className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.title}</p>
                    <ul>
                      {g.items.map((item) => (
                        <li key={item.id}>
                          <Link
                            href={item.href}
                            className="flex min-h-11 items-center rounded-md px-2 py-2 text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            onClick={() => {
                              setOpen(false);
                              router.refresh();
                            }}
                          >
                            {item.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null,
              )}
              {loading && (
                <p className="flex items-center gap-2 px-1 py-2 text-sm text-muted-foreground" role="status">
                  <Loader2 className="size-4 animate-spin" aria-hidden /> Searching…
                </p>
              )}
              {!loading && q.trim().length >= 2 && groups.every((g) => g.items.length === 0) && (
                <p className="flex items-center gap-2 px-1 py-2 text-sm text-muted-foreground">
                  <SearchX className="size-4 shrink-0" aria-hidden /> No results for “{q.trim()}”.
                </p>
              )}
            </div>
            <p className="mt-2 text-right text-xs text-muted-foreground">Esc to close</p>
          </div>
        </div>
      )}
    </>
  );
}
