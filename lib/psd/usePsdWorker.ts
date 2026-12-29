"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ParsedPsdMeta, PsdWorkerResponse } from "@/lib/id/types";

export type PsdWorkerStatus = "idle" | "parsing" | "ready" | "error";

type Pending = {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  kind: "parsed" | "bitmap" | "pong" | "disposed";
};

let seq = 0;
const nextId = () => `psd-${++seq}-${Date.now()}`;

/**
 * Promise-keyed bridge to workers/psd.worker.ts.
 * - parse()/getBitmap() return Promises keyed by request id (concurrent-safe).
 * - Duplicate getBitmap calls for the same layer id are deduplicated in-flight.
 * - Worker is created once and terminated on unmount.
 */
export function usePsdWorker() {
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef(new Map<string, Pending>());
  const bitmapInflightRef = useRef(new Map<string, Promise<ImageBitmap>>());
  const [status, setStatus] = useState<PsdWorkerStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const worker = new Worker(new URL("../../workers/psd.worker.ts", import.meta.url), {
      type: "module",
    });
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<PsdWorkerResponse>) => {
      const msg = event.data;
      const pending = msg.id ? pendingRef.current.get(msg.id) : undefined;
      if (msg.type === "error") {
        setStatus("error");
        setError(msg.message);
        if (msg.id && pending) {
          pending.reject(new Error(msg.message));
          pendingRef.current.delete(msg.id);
        }
        return;
      }
      if (!msg.id || !pending) return;
      pendingRef.current.delete(msg.id);
      if (msg.type === "parsed") {
        setStatus("ready");
        pending.resolve(msg.meta);
      } else if (msg.type === "bitmap") {
        pending.resolve(msg.bitmap);
      } else {
        pending.resolve(undefined);
      }
    };
    worker.onerror = (event) => {
      setStatus("error");
      setError(event.message || "PSD worker crashed.");
    };
    return () => {
      for (const p of pendingRef.current.values()) p.reject(new Error("PSD worker disposed."));
      pendingRef.current.clear();
      bitmapInflightRef.current.clear();
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const request = useCallback(<T>(kind: Pending["kind"], build: (id: string) => void): Promise<T> => {
    return new Promise<T>((resolve, reject) => {
      const worker = workerRef.current;
      if (!worker) return reject(new Error("PSD worker not ready."));
      const id = nextId();
      pendingRef.current.set(id, { resolve: resolve as (v: unknown) => void, reject, kind });
      build(id);
    });
  }, []);

  const parse = useCallback(
    async (file: File): Promise<ParsedPsdMeta> => {
      setStatus("parsing");
      setError(null);
      try {
        return await request<ParsedPsdMeta>("parsed", (id) => {
          workerRef.current?.postMessage({ type: "parse", id, file });
        });
      } catch (err) {
        setStatus("error");
        setError(err instanceof Error ? err.message : String(err));
        throw err;
      }
    },
    [request],
  );

  const getBitmap = useCallback(
    (layerId: string): Promise<ImageBitmap> => {
      const existing = bitmapInflightRef.current.get(layerId);
      if (existing) return existing;
      const promise = request<ImageBitmap>("bitmap", (id) => {
        workerRef.current?.postMessage({ type: "getBitmap", id, layerId });
      }).finally(() => bitmapInflightRef.current.delete(layerId));
      bitmapInflightRef.current.set(layerId, promise);
      return promise;
    },
    [request],
  );

  const dispose = useCallback(async () => {
    try {
      await request<void>("disposed", (id) => workerRef.current?.postMessage({ type: "dispose", id }));
    } catch {
      /* worker may already be gone */
    }
    setStatus("idle");
  }, [request]);

  const ping = useCallback(
    () => request<void>("pong", (id) => workerRef.current?.postMessage({ type: "ping", id })),
    [request],
  );

  return { parse, getBitmap, dispose, ping, status, error };
}
