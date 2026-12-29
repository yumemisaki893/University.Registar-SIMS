"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import jsQR from "jsqr";

/**
 * Mobile camera scanner. Only v2 payloads ({v:2,sid,t}) are acted on — arbitrary
 * decoded strings are ignored locally and never sent to the server.
 */
export function VerifyScanner() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function start() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setRunning(true);
      const tick = () => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas || video.readyState < 2) {
          if (streamRef.current) requestAnimationFrame(tick);
          return;
        }
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height);
          if (code) {
            try {
              const parsed = JSON.parse(code.data) as { v?: number; sid?: string; t?: string };
              if (parsed.v === 2 && parsed.sid && parsed.t) {
                streamRef.current?.getTracks().forEach((t) => t.stop());
                streamRef.current = null;
                router.push(`/verify/${parsed.sid}?t=${encodeURIComponent(parsed.t)}`);
                return;
              }
            } catch {
              /* not a v2 payload — keep scanning */
            }
          }
        }
        if (streamRef.current) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    } catch {
      setError("Camera unavailable or permission denied. Paste the payload instead.");
    }
  }

  function stop() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setRunning(false);
  }

  return (
    <div className="space-y-2">
      <video ref={videoRef} playsInline muted className="w-full max-w-sm rounded-md border" aria-label="Camera preview" />
      <canvas ref={canvasRef} className="hidden" aria-hidden />
      <div className="flex gap-2">
        {!running ? (
          <button type="button" onClick={start} className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground">
            Start camera scan
          </button>
        ) : (
          <button type="button" onClick={stop} className="inline-flex h-9 items-center rounded-md border px-4 text-sm font-medium">
            Stop
          </button>
        )}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <p className="text-xs text-muted-foreground">Only university ID QR codes (v2) are recognized.</p>
    </div>
  );
}
