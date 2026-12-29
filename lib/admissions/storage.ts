import "server-only";

/**
 * Blob storage with a dev fallback (no BLOB_READ_WRITE_TOKEN locally):
 * writes under public/uploads/<pathname> and returns a relative URL.
 * Production always sets the token, so the fallback branch never runs there.
 * Mirrors the Phase 9 signing fallback in lib/signatures/sign.ts.
 */
export async function storeFile(pathname: string, bytes: Uint8Array, contentType: string): Promise<string> {
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const { put } = await import("@vercel/blob");
    const stored = await put(pathname, Buffer.from(bytes), { access: "private", contentType });
    return stored.url;
  }
  const { mkdir, writeFile } = await import("node:fs/promises");
  const { join, dirname } = await import("node:path");
  const dest = join(process.cwd(), "public", "uploads", pathname);
  await mkdir(dirname(dest), { recursive: true });
  await writeFile(dest, bytes);
  return `/uploads/${pathname}`;
}
