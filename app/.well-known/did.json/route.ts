import { NextResponse } from "next/server";
import { getDidDocument } from "@/lib/credentials/issuance";

/** Public DID document — third parties resolve the issuer key here (no auth). */
export async function GET() {
  const doc = await getDidDocument();
  return NextResponse.json(doc, { headers: { "cache-control": "public, max-age=3600" } });
}
