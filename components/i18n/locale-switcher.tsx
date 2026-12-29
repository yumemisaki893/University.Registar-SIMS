"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function LocaleSwitcher() {
  const router = useRouter();
  const [locale, setLocale] = useState(() => (typeof document !== "undefined" && document.cookie.includes("NEXT_LOCALE=fil") ? "fil" : "en"));
  const selectCls = "h-9 rounded-md border border-input bg-transparent px-2 text-sm";
  return (
    <label className="inline-flex items-center gap-1 text-sm">
      <span className="sr-only">Language</span>
      <select
        aria-label="Language"
        className={selectCls}
        value={locale}
        onChange={(e) => {
          setLocale(e.target.value);
          document.cookie = `NEXT_LOCALE=${e.target.value}; path=/; max-age=${60 * 60 * 24 * 365}; SameSite=Lax`;
          router.refresh();
        }}
      >
        <option value="en">EN</option>
        <option value="fil">FIL</option>
      </select>
    </label>
  );
}
