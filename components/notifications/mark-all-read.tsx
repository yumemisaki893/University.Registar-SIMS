"use client";

import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { markAllNotificationsRead } from "@/lib/notifications/actions";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export function MarkAllReadButton() {
  const router = useRouter();
  const [done, setDone] = useOptimistic(false, (_s: boolean, a: "read-all") => a === "read-all");
  const [pending, start] = useTransition();
  const [label, setLabel] = useState("Mark all read");

  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending || done}
      onClick={() =>
        start(async () => {
          setDone("read-all");
          await markAllNotificationsRead();
          setLabel("All read");
          toast.success("All notifications marked read");
          router.refresh();
        })
      }
    >
      {label}
    </Button>
  );
}
