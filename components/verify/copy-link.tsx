"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function CopyLinkButton({ url }: { url: string }) {
  const [label, setLabel] = useState("Copy verification link");
  return (
    <Button
      size="sm"
      variant="ghost"
      onClick={async () => {
        await navigator.clipboard.writeText(url).catch(() => undefined);
        setLabel("Copied");
        setTimeout(() => setLabel("Copy verification link"), 1500);
      }}
    >
      {label}
    </Button>
  );
}
