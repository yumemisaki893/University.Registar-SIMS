"use client";

export function PrintButton() {
  return (
    <button type="button" className="no-print inline-flex h-9 items-center rounded-md border px-4 text-sm" onClick={() => window.print()}>
      Print
    </button>
  );
}
