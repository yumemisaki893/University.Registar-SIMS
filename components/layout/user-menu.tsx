"use client";

import { useState } from "react";
import { signOutAction } from "@/lib/auth/actions";
import type { CurrentUser } from "@/lib/auth/session";

function initials(name: string | null, email: string | null) {
  const source = (name ?? email ?? "?").trim();
  return source
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("") || "?";
}

/** Client-only user menu (display only — all authorization is server-side). */
export function UserMenu({ user }: { user: CurrentUser }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-md p-1 hover:bg-sidebar-accent"
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-sidebar-primary text-xs font-semibold text-sidebar-primary-foreground">
          {initials(user.name, user.email)}
        </span>
        <span className="hidden max-w-32 truncate text-left text-sm lg:block">
          {user.name ?? user.email ?? "User"}
        </span>
        <span className="hidden rounded-full border px-2 py-0.5 text-[11px] font-medium lg:inline-block">
          {user.role}
        </span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-50 mt-2 w-56 rounded-md border bg-popover p-2 shadow-md">
          <div className="space-y-0.5 px-2 py-1 text-sm">
            <p className="truncate font-medium">{user.name ?? "—"}</p>
            <p className="truncate text-xs text-muted-foreground">{user.email}</p>
            <p className="text-xs text-muted-foreground">Role: {user.role}</p>
          </div>
          <form action={signOutAction} className="mt-1 border-t pt-1">
            <button
              type="submit"
              role="menuitem"
              className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent"
            >
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
