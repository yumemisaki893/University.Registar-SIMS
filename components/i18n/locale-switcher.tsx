"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function LocaleSwitcher({ initialLocale }: { initialLocale?: string }) {
  const router = useRouter();
  const [locale, setLocale] = useState(() =>
    initialLocale === "fil" || initialLocale === "en"
      ? initialLocale
      : typeof document !== "undefined" && document.cookie.includes("NEXT_LOCALE=fil")
        ? "fil"
        : "en",
  );
  const selectCls = "h-10 rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <label className="inline-flex items-center gap-1 text-sm">
      <span className="sr-only">Language</span>
      <select
        aria-label="Language"
        className={selectCls}
        value={locale}
        onChange={(e) => {
          setLocale(e.target.value);
          document.cookie = `NEXT_LOCALE=${e.target.value}; path=/; max-age=${60 * 60 * 24 * 365}; SameSite=Lax${window.location.protocol === "https:" ? "; Secure" : ""}`;
          router.refresh();
        }}
      >
        <option value="en">EN</option>
        <option value="fil">FIL</option>
      </select>
    </label>
  );
}
