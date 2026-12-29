"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { uploadStudentPhoto } from "@/lib/sis/actions";
import { PHOTO_MAX_BYTES } from "@/lib/sis/schemas";
import { Button } from "@/components/ui/button";

export function PhotoUpload({ studentId, currentUrl }: { studentId: string; currentUrl?: string | null }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(file: File | undefined) {
    setError(null);
    if (!file) return;
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      setError("Photo must be JPEG or PNG.");
      return;
    }
    if (file.size > PHOTO_MAX_BYTES) {
      setError("Photo must be at most 2 MB.");
      return;
    }
    setPreview(URL.createObjectURL(file));
    setBusy(true);
    try {
      const res = await uploadStudentPhoto(studentId, file);
      if (!res.ok) setError(res.error.message);
      else router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const shown = preview ?? currentUrl ?? null;
  return (
    <div className="flex items-start gap-3">
      {shown ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={shown} alt="Student photo" className="size-20 rounded-md object-cover" />
      ) : (
        <div className="flex size-20 items-center justify-center rounded-md bg-muted text-xs text-muted-foreground">No photo</div>
      )}
      <div className="space-y-1">
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png"
          className="hidden"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
          {busy ? "Uploading…" : "Upload photo (≤2 MB, JPEG/PNG)"}
        </Button>
        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
    </div>
  );
}
