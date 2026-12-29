import { NextResponse } from "next/server";
import { list } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import pkg from "../../../package.json";

/** Unauthenticated health probe — returns only subsystem up/down + version (no internals). */
export async function GET() {
  let db: "up" | "down" = "down";
  try {
    await prisma.$queryRaw`SELECT 1`;
    db = "up";
  } catch {
    db = "down";
  }
  let blob: "up" | "down" = "down";
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      await list({ limit: 1 });
      blob = "up";
    } catch {
      blob = "down";
    }
  }
  const degraded = db === "down" || blob === "down";
  return NextResponse.json(
    { status: degraded ? "degraded" : "ok", db, blob, version: (pkg as { version: string }).version },
    { status: degraded ? 503 : 200 },
  );
}
