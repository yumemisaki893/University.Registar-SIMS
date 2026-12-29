"use client";

import { useRouter } from "next/navigation";
import { renewBorrowing } from "@/lib/library/actions";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export function RenewButtonPlaceholder({ borrowingId }: { borrowingId: string }) {
  const router = useRouter();
  return (
    <Button size="sm" variant="outline" onClick={async () => {
      const res = await renewBorrowing(borrowingId);
      if (res.ok) { toast.success(`Renewed — new due date ${res.data.dueAt.slice(0, 10)}`); router.refresh(); }
      else toast.error(res.error.message);
    }}>
      Renew
    </Button>
  );
}
