import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { ParsedPsdMeta } from "@/lib/id/types";

/**
 * IndexedDB cache for parsed PSD metadata (`psd-cache` / `parsed-meta`).
 * Bitmaps are NOT cached (not reliably structured-cloneable across sessions) —
 * they are re-fetched from the worker on demand.
 */
interface PsdCacheDB extends DBSchema {
  "parsed-meta": {
    key: string;
    value: { meta: ParsedPsdMeta; cachedAt: number };
  };
}

let dbPromise: Promise<IDBPDatabase<PsdCacheDB>> | null = null;

function db() {
  dbPromise ??= openDB<PsdCacheDB>("psd-cache", 1, {
    upgrade(database) {
      database.createObjectStore("parsed-meta");
    },
  });
  return dbPromise;
}

/** SHA-256 hex of the file bytes — the `psdParsedCacheKey`. */
export async function hashPsdFile(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function getCachedMeta(key: string): Promise<ParsedPsdMeta | null> {
  try {
    const entry = await (await db()).get("parsed-meta", key);
    return entry?.meta ?? null;
  } catch {
    return null;
  }
}

export async function putCachedMeta(key: string, meta: ParsedPsdMeta): Promise<void> {
  try {
    await (await db()).put("parsed-meta", { meta, cachedAt: Date.now() }, key);
  } catch {
    /* cache is best-effort */
  }
}

export async function deleteCachedMeta(key: string): Promise<void> {
  try {
    await (await db()).delete("parsed-meta", key);
  } catch {
    /* ignore */
  }
}
