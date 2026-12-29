import { NextResponse } from "next/server";
import { getSignedRevocationList } from "@/lib/credentials/issuance";

/** Public Bitstring Status List credential — cacheable, no auth (spec rule). */
export async function GET(_request: Request, { params }: { params: Promise<{ listId: string }> }) {
  const { listId } = await params;
  const list = await getSignedRevocationList(listId);
  if (!list) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json(list, { headers: { "cache-control": "public, max-age=300" } });
}
